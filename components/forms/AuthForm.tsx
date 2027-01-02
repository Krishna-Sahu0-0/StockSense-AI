'use client';

import { useRef, useState, type ReactNode } from 'react';
import type { FieldValues, UseFormHandleSubmit } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

const messages = {
    signIn: {
        idle: 'Sign in',
        pending: 'Signing in…',
        success: 'Signed in',
        error: 'Could not sign in. Check your email and password and try again.',
    },
    signUp: {
        idle: 'Create account',
        pending: 'Creating account…',
        success: 'Account created',
        error: 'Could not create your account. Check your details and try again, or sign in if you already have an account.',
    },
};

type Props<T extends FieldValues> = {
    destination: string;
    mode: keyof typeof messages;
    handleSubmit: UseFormHandleSubmit<T>;
    submit: (data: T) => Promise<{ success: boolean }>;
    children: ReactNode;
};

export default function AuthForm<T extends FieldValues>({ mode, destination, handleSubmit, submit, children }: Props<T>) {
    const router = useRouter();
    const locked = useRef(false);
    const [state, setState] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
    const busy = state === 'pending' || state === 'success';
    const copy = messages[mode];

    const onSubmit = handleSubmit(async data => {
        if (locked.current) return;
        locked.current = true;
        setState('pending');
        const result = await submit(data).catch(() => null);
        if (result?.success) {
            setState('success');
            router.replace(destination);
            return;
        }
        locked.current = false;
        setState('error');
    }, () => {
        if (!locked.current) setState('idle');
    });

    return (
        <form onSubmit={onSubmit} className="mb-3 space-y-5">
            {children}
            <div className="space-y-3">
                {state === 'error' && <p role="alert" className="text-sm text-destructive">{copy.error}</p>}
                <Button type="submit" disabled={busy} aria-busy={state === 'pending'} className="h-12 w-full text-base font-semibold">
                    {busy ? copy[state] : copy.idle}
                </Button>
                <span role="status" className="sr-only">{busy ? copy[state] : ''}</span>
            </div>
        </form>
    );
}
