import "server-only";
import { headers } from "next/headers";
import { safeError } from '@/lib/safe-error';
import { betterAuth } from "better-auth";
import { mongodbAdapter} from "better-auth/adapters/mongodb";
import { connectToDatabase} from "@/database/mongoose";
import { nextCookies} from "better-auth/next-js";

let authPromise: ReturnType<typeof createAuth> | undefined;

async function createAuth() {
    const mongoose = await connectToDatabase();
    const db = mongoose.connection.db;

    if(!db) throw new Error('MongoDB connection not found');

    const auth = betterAuth({
        logger: {
            log(level) {
                if (level === 'error') safeError('auth.provider', 'PROVIDER_FAILED');
            },
        },
        database: mongodbAdapter(db),
        secret: process.env.BETTER_AUTH_SECRET,
        baseURL: process.env.BETTER_AUTH_URL,
        emailAndPassword: {
            enabled: true,
            disableSignUp: false,
            requireEmailVerification: false,
            minPasswordLength: 8,
            maxPasswordLength: 128,
            autoSignIn: true,
        },
        plugins: [nextCookies()],
    });
    await auth.$context;
    return auth;
}

export function getAuth() {
    authPromise ??= createAuth().catch(() => {
        authPromise = undefined;
        throw safeError('auth.initialize', 'INITIALIZATION_FAILED');
    });
    return authPromise;
}

export async function getSession() {
    // Let Next.js defer rendering to request time before opening a database connection.
    const requestHeaders = await headers();
    const auth = await getAuth();
    try {
        const result = await auth.api.getSession({ headers: requestHeaders });
        if (!result || !result.user.id || result.session.userId !== result.user.id ||
            !(result.session.expiresAt.getTime() > Date.now())) return null;

        const { id, name, email } = result.user;
        return { user: { id, name, email } };
    } catch {
        throw safeError('auth.session', 'SESSION_FAILED');
    }
}
