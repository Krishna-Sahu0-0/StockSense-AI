'use server';

import { safeError } from '@/lib/safe-error';
import { getAuth, getSession } from "@/lib/better-auth/auth";
import {inngest} from "@/lib/inngest/client";
import { headers } from "next/headers";
import { limitRequests } from '@/lib/access';
import { INVESTMENT_GOALS, PREFERRED_INDUSTRIES, RISK_TOLERANCE_OPTIONS } from '@/lib/constants';

function validCredentials(input: SignInFormData) {
    return typeof input?.email === 'string' && input.email.length <= 254 &&
        /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(input.email) &&
        typeof input.password === 'string' && input.password.length >= 8 && input.password.length <= 128;
}

export async function signUpWithEmail(input: SignUpFormData) {
    if (!validCredentials(input)) return { success: false, error: 'Invalid credentials' };
    const { email, password, fullName, country, investmentGoals, riskTolerance, preferredIndustry } = input;
    if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 100 ||
        /[<>\r\n]/.test(fullName) || typeof country !== 'string' || !/^[A-Z]{2}$/.test(country) ||
        !INVESTMENT_GOALS.some(option => option.value === investmentGoals) ||
        !RISK_TOLERANCE_OPTIONS.some(option => option.value === riskTolerance) ||
        !PREFERRED_INDUSTRIES.some(option => option.value === preferredIndustry)) {
        return { success: false, error: 'Invalid profile' };
    }
    try {
        limitRequests('register', email.toLowerCase());
        const auth = await getAuth();
        const response = await auth.api.signUpEmail({ body: { email, password, name: fullName } })

        if (response.token && response.user) {
            await inngest.send({
                name: 'app/user.created',
                data: { email: response.user.email, name: response.user.name, country, investmentGoals, riskTolerance, preferredIndustry }
            })
        }

        return { success: true }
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
