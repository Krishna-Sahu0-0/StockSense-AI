'use server';

import { safeError } from '@/lib/safe-error';

import { getAuth } from "@/lib/better-auth/auth";
import {inngest} from "@/lib/inngest/client";
import {headers} from "next/headers";

export const signUpWithEmail = async ({ email, password, fullName, country, investmentGoals, riskTolerance, preferredIndustry }: SignUpFormData) => {
    try {
        const auth = await getAuth();
        const response = await auth.api.signUpEmail({ body: { email, password, name: fullName } })

        if(response) {
            await inngest.send({
                name: 'app/user.created',
                data: { email, name: fullName, country, investmentGoals, riskTolerance, preferredIndustry }
            })
        }

        return { success: true }
    } catch {
        const failure = safeError('auth.signUp', 'REQUEST_FAILED');
        return { success: false, error: failure.message }
    }
}

export const signInWithEmail = async ({ email, password }: SignInFormData) => {
    try {
        const auth = await getAuth();
        await auth.api.signInEmail({ body: { email, password } })

        return { success: true }
    } catch {
        const failure = safeError('auth.signIn', 'REQUEST_FAILED');
        return { success: false, error: failure.message }
    }
}

export const signOut = async () => {
    try {
        const auth = await getAuth();
        await auth.api.signOut({ headers: await headers() });
    } catch {
        const failure = safeError('auth.signOut', 'REQUEST_FAILED');
        return { success: false, error: failure.message }
    }
}
