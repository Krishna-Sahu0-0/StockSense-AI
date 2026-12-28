import 'server-only';
import { outcome } from '@/lib/nodemailer/outcomes';
import { createHash, randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { connectToDatabase } from '@/database/mongoose';
import { Alert, type AlertRecord } from '@/database/models/alert.model';
import { evaluateAlert, type AlertEvaluationState } from '@/lib/alert-engine';
import { deliverMail, mailTransport, type MailResult } from '@/lib/nodemailer';
import { template } from '@/lib/nodemailer/templates';
import { mailOrigin, preferenceId, unsubscribeUrl } from '@/lib/notification-preferences';

export type Observation = {
    symbol: string; session: { opensAt: number; closesAt: number };
    quote: { price: number; quotedAt: number; previousClose?: number };
};
type Rule = AlertRecord & { evaluationVersion?: number; evaluation?: AlertEvaluationState };
type Status = 'pending' | 'sending' | 'suppressed' | 'failed' | MailResult['status'];
type Occurrence = {
    _id: string; ruleId: ObjectId; version: number; userId: string; symbol: string;
    quotedAt: number; price: number; kind: Rule['kind']; direction: Rule['direction']; threshold: number;
    status: Status; due: number; attempts: number;
    claim?: string; fingerprint?: string; receipt?: MailResult;
};

let indexes: Promise<string[]> | undefined;

async function storage() {
    const { connection } = await connectToDatabase();
    if (!connection.db) throw new Error('Alert database unavailable');
    const db = connection.db;
    const occurrences = db.collection<Occurrence>('alertOccurrences');
    indexes ??= occurrences.createIndexes([
        { key: { status: 1, due: 1 }, name: 'alert_recovery' },
        { key: { userId: 1, quotedAt: -1 }, name: 'alert_history' },
    ]).catch(error => { indexes = undefined; throw error; });
    await indexes;
    return { connection, rules: db.collection<Rule>(Alert.collection.name),
        occurrences,
        users: db.collection<{ _id: ObjectId | string; email: string; alerts?: boolean }>('user') };
}

export async function ownerAlertSymbols(userId: string) {
    return (await storage()).rules.distinct('symbol', { state: 'active', userId });
}

export async function activeSymbols() {
    return (await storage()).rules.distinct('symbol', { state: 'active' });
}

export async function activeRules(symbol: string) {
    const rows = await (await storage()).rules.find({ state: 'active', symbol },
        { projection: { version: 1 } }).toArray();
    return rows.map(row => ({ id: String(row._id), version: row.version }));
}

export async function reserveAlert(id: string, version: number, observation: Observation, now: number) {
    const { connection, rules, occurrences } = await storage();
    const filter = { _id: new ObjectId(id), state: 'active' as const, version, symbol: observation.symbol };
    return connection.transaction(async session => {
        const rule = await rules.findOne(filter, { session });
        if (!rule) return { key: null, status: 'inactive-rule' };
        const { kind, direction, threshold, cooldownMinutes } = rule;
        const state = rule.evaluationVersion === version ? rule.evaluation : undefined;
        const decision = evaluateAlert({ rule: { kind, direction, threshold, cooldownMinutes },
            session: observation.session, quote: observation.quote, now, state });
        if (!decision.state || decision.state === state) return { key: null, status: decision.status };
        await rules.updateOne(filter, { $set: { evaluation: decision.state, evaluationVersion: version } }, { session });
        if (decision.status !== 'triggered') return { key: null, status: decision.status };
        const { price, quotedAt } = observation.quote;
        const key = [id, version, quotedAt].join('/');
        await occurrences.insertOne({ _id: key, ruleId: rule._id, version, symbol: rule.symbol,
            userId: rule.userId, kind, direction, threshold, price, quotedAt,
            status: 'pending', due: now, attempts: 0 }, { session });
        return { key, status: decision.status };
    });
}

const recoverable = ['pending', 'sending', 'retryable'] satisfies Status[];
export async function dueAlerts(now: number) {
    const rows = await (await storage()).occurrences.find({ status: { $in: recoverable }, due: { $lte: now } },
        { projection: { _id: 1 } }).sort({ due: 1 }).limit(100).toArray();
    return rows.map(row => row._id);
}

export async function dispatchAlert(key: string, now: number) {
    const { rules, users, occurrences } = await storage();
    const claim = randomUUID();
    const row = await occurrences.findOneAndUpdate({
        _id: key, status: { $in: recoverable }, due: { $lte: now },
    }, { $set: { claim, status: 'sending', due: now + 120 }, $inc: { attempts: 1 } }, { returnDocument: 'after' });
    if (!row) return outcome('not-due');
    const finish = async (status: Status, receipt?: MailResult) => {
        await occurrences.updateOne({ _id: key, claim }, { $set: { status, ...(receipt && { receipt }) }, $unset: { claim: '' } });
        return outcome(status, receipt);
    };
    if (row.attempts > 3 || now - row.quotedAt >= 23 * 3600) return finish(row.fingerprint ? 'unknown' : 'failed');
    const userId = /^[0-9a-f]{24}$/.test(row.userId) ? new ObjectId(row.userId) : row.userId;
    const [rule, user] = await Promise.all([
        rules.findOne({ _id: row.ruleId, userId: row.userId, version: row.version, state: 'active' }),
        users.findOne({ _id: userId, alerts: true }, { projection: { email: 1 } }),
    ]);
    if (!rule || !user?.email) return finish(row.fingerprint ? 'unknown' : 'suppressed');
    const subject = row.symbol + ' market alert';
    const mail = { to: user.email, subject, ...template(subject, [
        { text: row.symbol + ' crossed your ' + rule.direction + ' threshold of ' + rule.threshold +
            (rule.kind === 'percent' ? '% versus the previous close' : ' in quoted currency') +
            '. Observed price: ' + row.price + ' at ' + new Date(row.quotedAt * 1000).toISOString() + '.' },
        { text: 'Alert history and preferences', href: mailOrigin() + '/notifications' },
        { text: 'Unsubscribe from alert emails', href: unsubscribeUrl(preferenceId(user._id), 'alerts', row.quotedAt * 1000) },
    ]) };
    const mode = mailTransport().mode;
    const fingerprint = createHash('sha256').update(JSON.stringify([mode, process.env.MAIL_FROM, mail])).digest('hex');
    if (row.fingerprint && (row.fingerprint !== fingerprint || mode === 'gmail' ||
        (mode === 'brevo' && row.receipt?.status !== 'retryable'))) return finish('unknown');
    const prepared = await occurrences.updateOne({ _id: key, claim }, { $set: { fingerprint }, $unset: { receipt: '' } });
    if (!prepared.matchedCount) return outcome('skipped');
    const [active, subscribed] = await Promise.all([
        rules.findOne({ _id: row.ruleId, userId: row.userId, version: row.version, state: 'active' }, { projection: { _id: 1 } }),
        users.findOne({ _id: userId, email: mail.to, alerts: true }, { projection: { _id: 1 } }),
    ]);
    if (!active || !subscribed) return finish(row.fingerprint ? 'unknown' : 'suppressed');
    const receipt = await deliverMail(mail, 'alert/' + key);
    return finish(receipt.status === 'retryable' && row.attempts >= 3 ? 'failed' : receipt.status, receipt);
}

export async function alertHistory(userId: string) {
    const rows = await (await storage()).occurrences.find({ userId },
        { projection: { symbol: 1, kind: 1, direction: 1, threshold: 1, price: 1, quotedAt: 1, status: 1 } })
        .sort({ quotedAt: -1 }).limit(50).toArray();
    return rows.map(row => ({ id: row._id, symbol: row.symbol, direction: row.direction, threshold: row.threshold,
        kind: row.kind, price: row.price, quotedAt: row.quotedAt, status: row.status }));
}
