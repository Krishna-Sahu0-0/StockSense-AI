import { safeError } from '@/lib/safe-error';
import { betterAuth } from "better-auth";
import { mongodbAdapter} from "better-auth/adapters/mongodb";
import { connectToDatabase} from "@/database/mongoose";
import { nextCookies} from "better-auth/next-js";

let authInstance: Awaited<ReturnType<typeof createAuth>> | null = null;

async function createAuth() {
    const mongoose = await connectToDatabase();
    const db = mongoose.connection.db;

    if(!db) throw new Error('MongoDB connection not found');

    return betterAuth({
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
}

export const getAuth = async () => {
    try {
        authInstance ??= await createAuth();
        return authInstance;
    } catch {
        throw safeError('auth.initialize', 'INITIALIZATION_FAILED');
    }
}

export const auth = await getAuth();

export async function getSession(options: { headers: Headers }) {
    try {
        return await auth.api.getSession(options);
    } catch {
        throw safeError('auth.session', 'SESSION_FAILED');
    }
}
