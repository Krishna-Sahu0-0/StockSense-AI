'use client';

import LoadingRows from '@/components/LoadingRows';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import Link from 'next/link';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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

    if (!result) return <div className="min-h-0 overflow-hidden px-5"><LoadingRows label="Loading preferences…" rows={4} /></div>;
    if (result.status === 'signed-out') return <Link href="/sign-in" className="inline-flex min-h-11 items-center px-4 text-primary underline">Session ended. Sign in again</Link>;
    if (result.status === 'unavailable') return (
        <p role="status" className="p-5 text-sm">Could not load preferences.{' '}
            <button type="button" className="underline" onClick={() => {
                setResult(undefined);
                setAttempt(value => value + 1);
            }}>Retry</button>
        </p>
    );
    return <NotificationSettingsBody settings={result.settings} dialog />;
}

export default function NotificationDialog({ open, onOpenChange, restoreFocus }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    restoreFocus: () => void;
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent showCloseButton={false} className="preferences-dialog flex flex-col gap-0 rounded-2xl border-input bg-muted p-1 sm:max-w-xl supports-[backdrop-filter]:bg-muted/60 supports-[backdrop-filter]:backdrop-blur-md" onCloseAutoFocus={event => {
                event.preventDefault();
                restoreFocus();
            }}>
                <div className="flex min-h-0 flex-1 flex-col rounded-xl bg-card">
                    <DialogHeader className="relative shrink-0 gap-1 border-b p-4 pr-14 text-left sm:px-6 sm:pr-16">
                        <DialogTitle className="leading-tight">Notification preferences</DialogTitle>
                        <DialogClose aria-label="Close" className="absolute right-2 top-2 grid size-11 place-items-center rounded-md hover:bg-accent">
                            <X aria-hidden className="size-5" />
                        </DialogClose>
                        <DialogDescription>Choose which updates you want by email.</DialogDescription>
                    </DialogHeader>
                    {open && <Settings />}
                </div>
            </DialogContent>
        </Dialog>
    );
}
