'use client';

import { useRouter } from 'next/navigation';
import { useSyncExternalStore, useTransition } from 'react';
import { WifiOff } from 'lucide-react';

function subscribe(update: () => void) {
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
        window.removeEventListener('online', update);
        window.removeEventListener('offline', update);
    };
}

export function ConnectionNotice() {
    const offline = useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);
    return offline ? (
        <p role="status" className="flex items-center justify-center gap-2 bg-muted px-4 py-3 text-sm text-warning">
            <WifiOff aria-hidden className="size-5 shrink-0" />
            You’re offline. Reconnect before refreshing data or saving changes.
        </p>
    ) : null;
}

export function RetryPanel({ message, label }: { message: string; label: string }) {
    const router = useRouter();
    const [pending, start] = useTransition();
    return (
        <div className="mt-2 text-sm text-muted-foreground">
            <p role="status">{message}</p>
            <button type="button" className="min-h-11 font-medium text-primary hover:underline" disabled={pending}
                onClick={() => start(() => router.refresh())}>
                {pending ? 'Refreshing…' : label}
            </button>
        </div>
    );
}
