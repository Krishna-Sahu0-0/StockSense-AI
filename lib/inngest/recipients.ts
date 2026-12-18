import 'server-only';
import { preferenceId } from '@/lib/notification-preferences';

import { connectToDatabase } from '@/database/mongoose';
import { Watchlist } from '@/database/models/watchlist.model';
import { safeError } from '@/lib/safe-error';

export type DigestRecipient = User & { preferenceId: string };

export async function getAllUsersForNewsEmail(): Promise<DigestRecipient[]> {
    try {
        const { connection } = await connectToDatabase();
        if (!connection.db) throw new Error('Database unavailable');
        const users = await connection.db.collection('user').find(
            { dailyNews: true, email: { $type: 'string' }, name: { $type: 'string' } },
            { projection: { _id: 1, id: 1, email: 1, name: 1 } }
        ).toArray();

        return users.filter(user => user.email && user.name).map(user => ({
            id: String(user.id || user._id),
            preferenceId: preferenceId(user._id),
            email: user.email,
            name: user.name,
        }));
    } catch {
        throw safeError('user.listRecipients', 'REQUEST_FAILED');
    }
}

// Each Inngest step may run in a separate process.
export async function getRecipientSymbols(userId: User['id']): Promise<string[]> {
    if (typeof userId !== 'string' || !userId) return [];
    try {
        await connectToDatabase();
        const items = await Watchlist.find({ userId }, { symbol: 1 }).lean();
        return items.map(item => item.symbol);
    } catch {
        throw safeError('user.recipientSymbols', 'REQUEST_FAILED');
    }
}
