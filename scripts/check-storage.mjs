// Native driver metadata and aggregation only. Never initialize a Mongoose model.
export function topology(hello) {
  const sharded = hello.msg === 'isdbgrid';
  const replica = Boolean(hello.setName);
  const sessions = Number.isFinite(hello.logicalSessionTimeoutMinutes);
  return {
    topology: sharded ? 'sharded' : replica ? 'replica-set' : 'standalone-or-unknown',
    transactionCapable: sessions && (sharded ? hello.maxWireVersion >= 8 : replica && hello.maxWireVersion >= 7),
  };
}

export async function inspectStorage(db, name) {
  const capabilities = topology(await db.admin().command({ hello: 1 }));
  const collectionExists = await db.listCollections({ name }, { nameOnly: true }).hasNext();
  if (!collectionExists) {
    console.log({ ...capabilities, collectionExists, indexesReady: false });
    process.exitCode = 1;
    return null;
  }
  const collection = db.collection(name);
  const indexes = await collection.listIndexes().toArray();
  if (!capabilities.transactionCapable) process.exitCode = 1;
  return { collection, indexes, capabilities };
}

export function indexState(indexes, name, fields, unique, activeOnly = false) {
  const sameKey = index => Object.keys(index.key).join(',') === fields &&
    Object.values(index.key).every(direction => direction === 1);
  const candidates = indexes.filter(index => index.name === name || sameKey(index));
  if (!candidates.length) return 'missing';
  const valid = index => index.name === name && sameKey(index) && Boolean(index.unique) === unique &&
    !index.hidden && !index.sparse && (!index.collation || index.collation.locale === 'simple') &&
    (activeOnly ? index.partialFilterExpression?.state === 'active' &&
      Object.keys(index.partialFilterExpression).length === 1 : !index.partialFilterExpression);
  return candidates.length === 1 && valid(candidates[0]) ? 'ready' : 'conflict';
}
