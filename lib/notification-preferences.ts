import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { connectToDatabase } from '@/database/mongoose';
import { independentSecret, linkOrigin } from '@/lib/nodemailer/config';
import { safeError } from '@/lib/safe-error';

const categories = {
    dailyNews: 'daily market news',
    earnings: 'earnings reminders',
    alerts: 'price alerts',
} as const;
type Category = keyof typeof categories;
const lifetime = 30 * 86400;

export function mailOrigin() {
    const env = process.env;
    const deployed = env.RENDER === 'true' || (env.NODE_ENV === 'production' && (env.MAIL_TRANSPORT === 'resend' || env.MAIL_TRANSPORT === 'brevo'));
    const origin = linkOrigin(env.MAIL_APP_URL, deployed ? env.BETTER_AUTH_URL ?? '' : undefined);
    if (origin) return origin;
    throw safeError('mail.config', 'INVALID_MAIL_APP_URL');
}

function sign(payload: string) {
    const secret = process.env.MAIL_UNSUBSCRIBE_SECRET;
    if (!secret || !independentSecret(process.env)) throw safeError('mail.config', 'INVALID_UNSUBSCRIBE_SECRET');
    return createHmac('sha256', secret).update(mailOrigin() + '/unsubscribe/' + payload).digest('base64url');
}

// Preserve MongoDB's actual key type, including legacy string IDs.
export function preferenceId(id: ObjectId | string) {
    const key = typeof id === 'string' ? 's-' + id : 'o-' + id.toHexString();
    if (!/^(?:o-[a-f0-9]{24}|s-[A-Za-z0-9_-]{1,128})$/.test(key)) {
        throw safeError('mail.preferences', 'INVALID_OWNER');
    }
    return key;
}

function owner(key: string) {
    return key.startsWith('o-') ? new ObjectId(key.slice(2)) : key.slice(2);
}

export function unsubscribeUrl(key: string, category: Category, issuedAt: number) {
    if (preferenceId(owner(key)) !== key || !Object.hasOwn(categories, category)) {
        throw safeError('mail.preferences', 'INVALID_INPUT');
    }
    const payload = ['v1', category, key, Math.floor(issuedAt / 1000) + lifetime].join('.');
    return mailOrigin() + '/unsubscribe?token=' + payload + '.' + sign(payload);
}

export function verifyUnsubscribe(token: string) {
    if (token.length > 256) return;
    const match = /^(v1\.([a-zA-Z]+)\.(o-[a-f0-9]{24}|s-[A-Za-z0-9_-]{1,128})\.(\d{10}))\.([A-Za-z0-9_-]{43})$/.exec(token);
    if (!match || !Object.hasOwn(categories, match[2])) return;
    const [, payload, field, key, expiry, mac] = match;
    const now = Math.floor(Date.now() / 1000);
    if (+expiry <= now || +expiry > now + lifetime ||
        !timingSafeEqual(Buffer.from(mac), Buffer.from(sign(payload)))) return;
    const category = field as Category;
    return { key, category, label: categories[category] };
}

async function users() {
    const { connection } = await connectToDatabase();
    if (!connection.db) throw safeError('mail.preferences', 'DATABASE_UNAVAILABLE');
    return connection.db.collection<{ _id: ObjectId | string; email: string } & Partial<Record<Category, boolean>>>('user');
}

export async function stillSubscribed(key: string, email: string, category: Category) {
    try {
        return !!await (await users()).findOne(
            { _id: owner(key), email, [category]: true }, { projection: { _id: 1 } },
        );
    } catch {
        throw safeError('mail.preferences', 'READ_FAILED');
    }
}

export async function unsubscribe(token: string) {
    const verified = verifyUnsubscribe(token);
    if (!verified) return false;
    const result = await (await users()).updateOne(
        { _id: owner(verified.key) }, { $set: { [verified.category]: false } },
    );
    return result.matchedCount === 1;
}
