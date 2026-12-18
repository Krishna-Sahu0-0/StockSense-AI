'use server';

import { safeError } from '@/lib/safe-error';
import { getAuth, getSession } from "@/lib/better-auth/auth";
import { headers } from "next/headers";
import { limitRequests } from '@/lib/access';
import { INVESTMENT_GOALS, PREFERRED_INDUSTRIES, RISK_TOLERANCE_OPTIONS } from '@/lib/constants';

function validCredentials(input: SignInFormData) {
    return typeof input?.email === 'string' && input.email.length <= 254 &&
        /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(input.email) &&
        typeof input.password === 'string' && input.password.length >= 8 && input.password.length <= 128;
}

function choices(input: Partial<NotificationChoices>): NotificationChoices | null {
    const { dailyNews = false, earnings = false, alerts = false } = input;
    if ([dailyNews, earnings, alerts].some(value => typeof value !== 'boolean')) return null;
    return { dailyNews, earnings, alerts };
}

export async function signUpWithEmail(input: SignUpFormData) {
    if (!validCredentials(input)) return { success: false, error: 'Invalid credentials' };
    const { email, password, fullName, country, investmentGoals, riskTolerance, preferredIndustry } = input;
    const notifications = choices(input);
    if (!notifications || typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 100 ||
        /[<>\r\n]/.test(fullName) || typeof country !== 'string' || !/^[A-Z]{2}$/.test(country) ||
        !INVESTMENT_GOALS.some(option => option.value === investmentGoals) ||
        !RISK_TOLERANCE_OPTIONS.some(option => option.value === riskTolerance) ||
        !PREFERRED_INDUSTRIES.some(option => option.value === preferredIndustry)) {
        return { success: false, error: 'Invalid profile' };
    }
    try {
        limitRequests('register', email.toLowerCase());
        const auth = await getAuth();
        const response = await auth.api.signUpEmail({
            body: {
                email, password, name: fullName.trim(), country, investmentGoals,
                riskTolerance, preferredIndustry, ...notifications,
            },
        });
        if (!response.token || !response.user?.id) {
            return { success: false, error: 'Please sign in to continue.' };
        }
        return { success: true };
    } catch {
        const failure = safeError('auth.signUp', 'REQUEST_FAILED');
        return { success: false, error: failure.message }
    }
}

export async function signInWithEmail(input: SignInFormData) {
    if (!validCredentials(input)) return { success: false, error: 'Invalid credentials' };
    const { email, password } = input;
    try {
        limitRequests('login', email.toLowerCase());
        const auth = await getAuth();
        await auth.api.signInEmail({ body: { email, password } })

        return { success: true }
    } catch {
        const failure = safeError('auth.signIn', 'REQUEST_FAILED');
        return { success: false, error: failure.message }
    }
}

export async function signOut() {
    try {
        const session = await getSession();
        limitRequests('logout', session?.user.id ?? 'anonymous');
        const auth = await getAuth();
        await auth.api.signOut({ headers: await headers() });
        return { success: true };
    } catch {
        const failure = safeError('auth.signOut', 'REQUEST_FAILED');
        return { success: false, error: failure.message }
    }
}

export async function updateNotifications(input: NotificationChoices) {
    if (!input || !['dailyNews', 'earnings', 'alerts'].every(key => Object.hasOwn(input, key))) {
        return { success: false };
    }
    const notifications = choices(input);
    if (!notifications) return { success: false };
    try {
        const session = await getSession();
        if (!session) return { success: false };
        limitRequests('preferences', session.user.id);
        const auth = await getAuth();
        // Better Auth updates only the owner of the current request cookie.
        await auth.api.updateUser({ headers: await headers(), body: notifications });
        return { success: true };
    } catch {
        safeError('auth.preferences', 'UPDATE_FAILED');
        return { success: false };
    }
}
