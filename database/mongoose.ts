import { safeError } from '../lib/safe-error';
import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI;

declare global {
    var mongooseCache: {
        conn: typeof mongoose | null;
        promise: Promise<typeof mongoose> | null;
    }
}

let cached = global.mongooseCache;

if(!cached) {
    cached = global.mongooseCache = { conn: null, promise: null };
}

export const connectToDatabase = async () => {
    if(cached.conn) return cached.conn;

    if (!MONGODB_URI) throw safeError('database.connect', 'CONFIG_MISSING');

    try {
        cached.promise ??= mongoose.connect(MONGODB_URI, { bufferCommands: false });
        cached.conn = await cached.promise;
    } catch {
        cached.promise = null;
        throw safeError('database.connect', 'CONNECTION_FAILED');
    }

    return cached.conn;
}
