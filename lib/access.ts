import 'server-only';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/better-auth/auth';
import { safeError } from '@/lib/safe-error';

const limits = { admin: 30, login: 10, register: 5, logout: 30, preferences: 15, search: 60, read: 60, membership: 30, alerts: 30 };
type Operation = keyof typeof limits;

// Per-process fixed window. The aggregate ceiling also bounds key cardinality.
const counts = new Map<string, number>();
let resetAt = 0;
let total = 0;

export function limitRequests(operation: Operation, key: string) {
    const now = Date.now();
    if (now >= resetAt) {
        counts.clear();
        total = 0;
        resetAt = now + 60_000;
    }
    const bucket = operation + ':' + key;
    const count = counts.get(bucket) ?? 0;
    if (total >= 600 || count >= limits[operation]) {
        throw safeError(operation, 'RATE_LIMITED');
    }
    counts.set(bucket, count + 1);
    total++;
}

export async function requireOwner(operation: 'search' | 'read' | 'membership' | 'alerts') {
    const session = await getSession();
    if (!session) redirect('/sign-in');
    const id = session.user.id;
    limitRequests(operation, id);
    return id;
}

export function validSymbol(value: unknown): value is string {
    return typeof value === 'string' && /^[a-z0-9][a-z0-9.-]{0,23}$/i.test(value);
}

export function normalizeSymbol(value: unknown) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    return validSymbol(trimmed) ? trimmed.toUpperCase() : undefined;
}
