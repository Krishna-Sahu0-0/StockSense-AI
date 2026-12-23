// Optional integration check. Requires a local mongod executable. Never reads a database URI.
import { randomUUID } from 'node:crypto';
import { topology } from './check-storage.mjs';
import assert from 'node:assert/strict';
import { testAlertWorkflows } from './test-alert-workflows.mjs';
import { testAdmin } from './test-admin.mjs';
import { testMembership } from './test-membership.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempDisposableSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { runInThisContext } from 'node:vm';
import { MongoClient } from 'mongodb';
import mongoose from 'mongoose';
import ts from 'typescript';

const temp = mkdtempDisposableSync(join(tmpdir(), 'stocksense-test-alerts-'));
const port = 50000 + Math.floor(Math.random() * 10000);
const host = '127.0.0.1:' + port;
const uri = 'mongodb://' + host + '/fixture';
const child = spawn('mongod', ['--dbpath', temp.path, '--bind_ip', '127.0.0.1', '--port', String(port),
  '--replSet', 'fixture', '--wiredTigerCacheSizeGB', '0.25', '--logpath', join(temp.path, 'mongod.log')],
{ windowsHide: true, stdio: 'ignore' });
const client = new MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 90000 });

let owner = 'A';
const modules = {
  mongoose, 'server-only': {}, 'next/cache': { revalidatePath() {} },
  'next/navigation': { redirect() { throw new Error('signed out'); } },
  '@/lib/better-auth/auth': { getSession: async () => ({ user: { id: owner } }) },
  '@/lib/watchlist': { verifyListing: async () => ({ ok: true, company: 'Fixture Co' }) },
  'node:crypto': { randomUUID },
};

function load(file) {
  const { outputText } = ts.transpileModule(readFileSync(file + '.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const exports = {};
  runInThisContext('(function(require, exports) {' + outputText + '\n})', { filename: file })(name => {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  }, exports);
  modules['@/' + file] = exports;
  return exports;
}

function checkIndexes(expected, target = uri, watchlist = false) {
  const result = spawnSync(process.execPath, [watchlist ? 'scripts/check-watchlist.mjs' : 'scripts/check-alerts.mjs'], {
    windowsHide: true, encoding: 'utf8', env: { ...process.env, ALERT_CHECK_URI: target, WATCHLIST_CHECK_URI: target },
  });
  assert.equal(result.status, expected, result.stderr);
  return result.stdout;
}

try {
  await once(child, 'spawn');
  await client.connect();
  const admin = client.db().admin();
  assert.equal((await admin.command({ serverStatus: 1 })).pid, child.pid);
  await admin.command({ replSetInitiate: { _id: 'fixture', members: [{ _id: 0, host }] } });
  for (let i = 0; i < 100 && !(await admin.command({ hello: 1 })).isWritablePrimary; i++) await delay(100);
  const connecting = mongoose.connect(uri + '?replicaSet=fixture', { bufferCommands: false });
  load('lib/safe-error');
  load('lib/access');
  const { percentPreset: [up, down] } = load('lib/alert-rules');
  const { Alert } = load('database/models/alert.model');
  await connecting;
  assert.match(checkIndexes(1), /collectionExists: false/);

  assert.match(checkIndexes(1, uri, true), /collectionExists: false/);
  assert.equal(topology({ maxWireVersion: 25, logicalSessionTimeoutMinutes: 30 }).transactionCapable, false);
  assert.equal(topology({ msg: 'isdbgrid', maxWireVersion: 8, logicalSessionTimeoutMinutes: 30 }).transactionCapable, true);
  const legacy = client.db('legacy').collection('alerts');
  const sample = { userId: 'A', state: 'active', kind: 'price', direction: 'above', threshold: 45 };
  await legacy.insertMany([{ ...sample, symbol: 'JPM' }, { ...sample, symbol: ' jpm ' }]);
  const before = await legacy.find().toArray();
  assert.match(checkIndexes(1, 'mongodb://' + host + '/legacy'), /duplicateGroups: 1/);
  assert.deepEqual(await legacy.find().toArray(), before);
  assert.equal((await legacy.listIndexes().toArray()).length, 1);

  await legacy.createIndex({ symbol: 1 }, { name: 'unique_active_rule' });
  const conflict = checkIndexes(1, 'mongodb://' + host + '/legacy');
  assert.match(conflict, /activeIndex: 'conflict'/);
  assert.match(conflict, /lookupIndex: 'missing'/);
  assert.equal((await legacy.listIndexes().toArray()).length, 2);
  await client.db('legacy').collection('watchlists').createIndex({ userId: 1, symbol: 1 });
  assert.match(checkIndexes(1, 'mongodb://' + host + '/legacy', true), /membershipIndex: 'conflict'/);
  const { Watchlist } = load('database/models/watchlist.model');
  load('lib/alert-store');
  const { setWatchlistMembership: save } = load('lib/actions/watchlist.actions');
  const { createAlert, listAlerts, updateAlert, pauseAlert, resumeAlert, deleteAlert } = load('lib/actions/alert.actions');
  await Watchlist.init();
  assert.match(checkIndexes(0, uri, true), /transactionCapable: true/);
  owner = 'startup';
  const key = { userId: owner, symbol: 'JPM' };
  const rows = client.db().collection('alerts');
  const rule = { ...up, cooldownMinutes: 60 };
  assert.ok((await save('JPM', true)).ok);
  const createIndexes = Alert.createIndexes;
  try {
    Alert.createIndexes = async () => { throw Object.assign(new Error('fixture'), { code: 13 }); };
    assert.equal((await createAlert('JPM', rule)).code, 'WRITE_FAILED');
    assert.equal(await rows.countDocuments(key), 0);
  } finally {
    Alert.createIndexes = createIndexes;
  }
  const created = await createAlert('JPM', rule);
  assert.ok(created.ok);
  assert.match(checkIndexes(0), /duplicateGroups: 0/);
  const persisted = async (version, state, threshold) => {
    assert.equal(await rows.countDocuments(key), 1);
    assert.equal(await rows.countDocuments({ ...key, ...rule, version, state, threshold }), 1);
  };
  await persisted(1, 'active', 3);
  assert.equal((await createAlert('JPM', rule)).code, 'CONFLICT');
  await persisted(1, 'active', 3);
  const id = created.alert.id;
  await mongoose.disconnect();
  await mongoose.connect(uri + '?replicaSet=fixture', { bufferCommands: false });
  assert.equal((await listAlerts('JPM'))[0].id, id);
  const revision = async () => (await client.db().collection('watchlists').findOne(key)).alertRevision;
  const beforeWrite = await revision();
  const originalSave = Alert.prototype.save;
  try {
    Alert.prototype.save = async function(options) {
      await originalSave.call(this, options);
      throw new Error('abort after write');
    };
    assert.equal((await updateAlert(id, 1, { ...rule, threshold: 4 })).code, 'WRITE_FAILED');
    await persisted(1, 'active', 3);
    assert.equal(await revision(), beforeWrite);
  } finally {
    Alert.prototype.save = originalSave;
  }
  assert.ok((await updateAlert(id, 1, { ...rule, threshold: 4 })).ok);
  await persisted(2, 'active', 4);
  assert.equal((await pauseAlert(id, 1)).code, 'STALE_OR_MISSING');
  await persisted(2, 'active', 4);
  assert.ok((await pauseAlert(id, 2)).ok);
  await persisted(3, 'paused', 4);
  assert.ok((await resumeAlert(id, 3)).ok);
  await persisted(4, 'active', 4);
  assert.ok((await deleteAlert(id, 4)).ok);
  assert.equal(await rows.countDocuments(key), 0);
  owner = 'A';
  assert.equal((await createAlert('JPM', up)).code, 'NOT_WATCHED');
  await save('JPM', true);
  const attempts = await Promise.all(Array.from({ length: 5 }, () => createAlert(' jpm ', up)));
  assert.equal(attempts.filter(result => result.ok).length, 1);
  assert.equal(attempts.filter(result => result.code === 'CONFLICT').length, 4);
  assert.equal(await rows.countDocuments({ ...key, userId: 'A' }), 1);
  const [first] = await listAlerts();
  assert.equal(first.symbol, 'JPM');
  assert.equal(first.version, 1);
  assert.equal(first.cooldownMinutes, 60);
  const second = (await createAlert('JPM', down)).alert;
  assert.equal((await updateAlert(second.id, 1, { ...up, cooldownMinutes: 2 })).code, 'CONFLICT');

  owner = 'B';
  assert.equal((await listAlerts()).length, 0);
  await save('JPM', true);
  assert.ok((await createAlert('JPM', up)).ok);
  for (const action of [updateAlert, pauseAlert, resumeAlert, deleteAlert]) {
    assert.equal((await action(first.id, 1, down)).code, 'STALE_OR_MISSING');
    assert.equal(await rows.countDocuments({ ...key, userId: 'A', ...rule, version: 1, state: 'active' }), 1);
  }
  owner = 'A';
  assert.equal((await pauseAlert(first.id, 1)).alert.version, 2);
  assert.equal((await deleteAlert(first.id, 1)).code, 'STALE_OR_MISSING');
  const replacement = (await createAlert('JPM', up)).alert;
  assert.equal((await resumeAlert(first.id, 2)).code, 'CONFLICT');
  assert.ok((await deleteAlert(replacement.id, 1)).ok);
  assert.ok((await resumeAlert(first.id, 2)).ok);
  const owned = { userId: owner, symbol: 'JPM' };
  const snapshot = () => rows.find(owned).sort({ _id: 1 }).toArray();
  const beforeRollback = await snapshot();
  assert.equal(beforeRollback.length, 2);
  const other = await rows.findOne({ ...owned, userId: 'B' });
  const history = client.db().collection('alertOccurrences');
  const occurrence = { ...owned, ruleId: first.id, status: 'captured' };
  await history.insertOne(occurrence);
  const original = Alert.updateMany;
  try {
    Alert.updateMany = async () => { throw new Error('isolated pause failure'); };
    assert.equal((await save('JPM', false)).code, 'DATABASE_ERROR');
    assert.ok(await Watchlist.exists({ userId: owner, symbol: 'JPM' }));
    assert.deepEqual(await snapshot(), beforeRollback);
    assert.ok((await listAlerts()).every(rule => rule.state === 'active'));
  } finally {
    Alert.updateMany = original;
  }
  const alreadyPaused = (await createAlert('JPM', { ...up, threshold: 7 })).alert;
  assert.ok((await pauseAlert(alreadyPaused.id, 1)).ok);
  const beforeRemoval = await snapshot();
  const invalidated = [];
  const cache = modules['next/cache'];
  cache.revalidatePath = path => {
    invalidated.push(path);
    if (path === '/watchlist') throw new Error('SENTINEL_REFRESH');
  };
  try {
    assert.deepEqual(await save(' jpm ', false, 'B'), { ok: true, added: false, refreshRequired: true });
  } finally {
    cache.revalidatePath = () => {};
  }
  assert.deepEqual(invalidated, ['/watchlist', '/stocks/JPM']);
  assert.equal(await Watchlist.exists(owned), null);
  const afterRemoval = await snapshot();
  assert.equal(afterRemoval.length, 3);
  for (const [i, row] of afterRemoval.entries()) {
    const previous = beforeRemoval[i];
    assert.equal(row.state, 'paused');
    assert.equal(row.version, previous.version + Number(previous.state === 'active'));
    if (previous.state === 'paused') assert.deepEqual(row, previous);
  }
  assert.ok((await save('JPM', false)).ok);
  assert.deepEqual(await snapshot(), afterRemoval);
  assert.deepEqual(await history.findOne({ _id: occurrence._id }), occurrence);
  assert.deepEqual(await rows.findOne({ ...owned, userId: 'B' }), other);
  assert.ok(await Watchlist.exists({ ...owned, userId: 'B' }));
  assert.ok((await listAlerts()).every(rule => rule.state === 'paused'));
  assert.equal((await resumeAlert(first.id, 4)).code, 'NOT_WATCHED');
  await save('JPM', true);
  assert.deepEqual(await snapshot(), afterRemoval);
  assert.ok((await listAlerts()).every(rule => rule.state === 'paused'));
  assert.ok((await resumeAlert(first.id, 4)).ok);
  const price = { kind: 'price', direction: 'above', threshold: 120 };
  assert.equal((await updateAlert(first.id, 5, price)).alert.kind, 'price');
  const [removed, raced] = await Promise.all([save('JPM', false), createAlert('JPM', { ...price, threshold: 121 })]);
  assert.ok(removed.ok);
  assert.ok(raced.ok || raced.code === 'NOT_WATCHED');
  assert.equal(await Watchlist.exists(owned), null);
  assert.equal(await rows.countDocuments(owned), 3 + Number(raced.ok));
  assert.ok((await listAlerts()).every(rule => rule.state === 'paused'));
  owner = 'B';
  assert.equal((await listAlerts())[0].state, 'active');
  for (let i = 0; i < 9; i++) assert.ok((await createAlert('JPM', { ...price, threshold: i + 1 })).ok);
  assert.equal((await createAlert('JPM', price)).code, 'LIMIT');
  assert.match(checkIndexes(0), /uniqueActive: true/);
  console.log('Alert replica set checks passed');
  await testAlertWorkflows({ load, modules, mongoose, Alert });
  await testAdmin({ load, modules, mongoose });
  await testMembership({ load, modules, mongoose, db: client.db() });
} finally {
  await mongoose.disconnect();
  await client.close();
  if (child.pid && child.exitCode === null && !child.signalCode) {
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  temp.remove();
}
