'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { readNotificationSettings } from '@/lib/actions/notification.actions';
import NotificationSettingsBody from '@/components/forms/NotificationSettingsBody';

type Result = Awaited<ReturnType<typeof readNotificationSettings>>;

function Settings() {
    const [result, setResult] = useState<Result>();
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let current = true;
        void readNotificationSettings()
            .catch(() => ({ status: 'unavailable' } as const))
            .then(value => { if (current) setResult(value); });
        return () => { current = false; };
    }, [attempt]);

    if (!result) return <p role="status">Loading preferences…</p>;
    if (result.status === 'signed-out') return <Link href="/sign-in" className="underline">Sign in again</Link>;
    if (result.status === 'unavailable') return (
        <p role="status">Could not load preferences.{' '}
            <button type="button" className="underline" onClick={() => {
                setResult(undefined);
                setAttempt(value => value + 1);
            }}>Retry</button>
        </p>
    );
    return <NotificationSettingsBody settings={result.settings} />;
}

export default function NotificationDialog({ open, onOpenChange, restoreFocus }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    restoreFocus: () => void;
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="block bg-gray-800 p-0 text-gray-200 sm:max-w-xl" onCloseAutoFocus={event => {
                event.preventDefault();
                restoreFocus();
            }}>
                <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-6">
                    <DialogHeader className="mb-6 pr-8 text-left">
                        <DialogTitle>Notification preferences</DialogTitle>
                        <DialogDescription>Choose which updates you want by email.</DialogDescription>
                    </DialogHeader>
                    {open && <Settings />}
                </div>
            </DialogContent>
        </Dialog>
    );
}
