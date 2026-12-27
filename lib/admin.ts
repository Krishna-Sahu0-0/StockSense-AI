import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { connectToDatabase } from '@/database/mongoose';
import { getSession } from '@/lib/better-auth/auth';
import { limitRequests, normalizeSymbol } from '@/lib/access';
import { MARKET_UNIVERSE } from '@/lib/constants';

export function isAdmin(id: string) {
    const ids = (process.env.STOCKSENSE_ADMIN_IDS ?? '').split(',').map(value => value.trim());
    return ids.every(value => /^[a-zA-Z0-9_-]{1,128}$/.test(value)) && ids.includes(id);
}

async function requireAdmin() {
    const session = await getSession();
    if (!session || !isAdmin(session.user.id)) notFound();
    limitRequests('admin', session.user.id);
    return createHash('sha256').update(session.user.id).digest('hex');
}

type Catalog = { _id: string; symbols: string[]; version: number };
type Story = { _id: string; title: string; body: string; published: boolean; updated: Date; version: number };

async function storage() {
    const { connection } = await connectToDatabase();
    const db = connection.db;
    if (!db) throw new Error('Unavailable');
    return { connection, db, catalog: db.collection<Catalog>('dashboardCatalog'), news: db.collection<Story>('editorialNews') };
}

const initial = { _id: 'dashboard', version: 0, symbols: MARKET_UNIVERSE };

export async function dashboardContent() {
    const { catalog, news } = await storage();
    const current = await catalog.findOne({ _id: initial._id });
    const stories = await news.find({ published: true }).sort({ updated: -1 }).limit(5).toArray();
    return { symbols: current?.symbols ?? initial.symbols, stories };
}

export async function administration() {
    await requireAdmin();
    const { db, catalog, news } = await storage();
    const since = new Date(Date.now() - 7 * 86400000);
    const [current, stories, registrations, sessions, saves, active] = await Promise.all([
        catalog.findOne({ _id: initial._id }),
        news.find().sort({ updated: -1 }).toArray(),
        db.collection('user').countDocuments({ createdAt: { $gte: since } }),
        db.collection('session').countDocuments({ expiresAt: { $gt: new Date() } }),
        db.collection('watchlists').countDocuments({ addedAt: { $gte: since } }),
        db.collection('alerts').countDocuments({ state: 'active' }),
    ]);
    const jobs = await Promise.all([
        ['Welcome', 'user', 'welcomeState'], ['Daily digest', 'digestDeliveries', 'result.status'],
        ['Market alert', 'alertOccurrences', 'status'], ['Earnings', 'earningsDeliveries', 'receipt.status'],
    ].map(async ([name, collection, field]) => {
        const groups = await db.collection(collection).aggregate([
            { $match: { [field]: { $exists: true } } },
            { $group: { _id: '$' + field, count: { $sum: 1 } } },
        ]).toArray();
        const allowed = ['accepted', 'captured', 'retryable', 'failed', 'permanent', 'unknown', 'suppressed',
            'pending', 'queued', 'sending', 'exhausted', 'optedOut', 'noNews', 'lookupError'];
        return { name, counts: groups.filter(group => allowed.includes(group._id))
            .map(group => ({ status: String(group._id), count: Number(group.count) })) };
    }));
    return { catalog: current ?? initial, stories, registrations, sessions, saves, active, jobs };
}

function plain(value: FormDataEntryValue | null, max: number) {
    if (typeof value !== 'string' || value.length > max || /[<>\p{Cf}]/u.test(value)) return '';
    return value.replace(/\s+/g, ' ').trim();
}

export async function changeAdministration(data: FormData) {
    const actor = await requireAdmin();
    const operation = data.get('operation');
    const version = Number(data.get('version'));
    if (typeof operation !== 'string' || !Number.isSafeInteger(version) || version < 0) return false;
    const { connection, db, news, catalog } = await storage();
    return connection.transaction(async session => {
        const updated = new Date();
        let target: string;
        if (operation === 'catalog') {
            const raw = data.get('symbols');
            if (typeof raw !== 'string' || raw.length > 400) return false;
            const entries = raw.trim().split(/[\s,]+/);
            const symbols = entries.map(normalizeSymbol).filter((symbol): symbol is string => !!symbol);
            if (symbols.length !== entries.length || symbols.length > 12 ||
                new Set(symbols).size !== symbols.length) return false;
            const current = await catalog.findOne({ _id: initial._id }, { session }) ?? initial;
            if (current.version !== version) return false;
            await catalog.replaceOne({ _id: initial._id }, { symbols, version: version + 1 },
                { session, upsert: true });
            target = symbols.join(',');
        } else if (operation === 'draft') {
            const title = plain(data.get('title'), 120);
            const body = plain(data.get('body'), 1500);
            if (!title || !body) return false;
            target = randomUUID();
            await news.insertOne({ _id: target, title, body, published: false, updated, version: 1 }, { session });
        } else if (operation === 'publish' || operation === 'unpublish') {
            const id = data.get('id');
            if (typeof id !== 'string' || id.length !== 36) return false;
            const published = operation === 'publish';
            const result = await news.updateOne({ _id: id, version, published: !published },
                { $set: { published, updated }, $inc: { version: 1 } }, { session });
            if (!result.matchedCount) return false;
            target = id;
        } else return false;
        await db.collection('adminAudit').insertOne({ actor, operation, target, version, updated }, { session });
        return true;
    });
}
