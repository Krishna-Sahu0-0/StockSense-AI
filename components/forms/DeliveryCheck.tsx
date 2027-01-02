'use client';

import { useActionState } from 'react';
import { requestDeliveryCheck } from '@/lib/actions/delivery-check.actions';

export default function DeliveryCheck() {
    const [message, action, pending] = useActionState(requestDeliveryCheck, '');
    return (
        <form action={action} className="space-y-2 rounded-xl border p-4 text-sm">
            <h2 className="font-semibold">Delivery check</h2>
            <p className="text-muted-foreground">This one-time check is separate from saving your preferences.</p>
            <button type="submit" disabled={pending || Boolean(message)} aria-busy={pending}
                className="min-h-11 scroll-mb-36 rounded-md border px-3 py-2 text-primary enabled:hover:bg-accent">
                {pending ? 'Sending…' : 'Send one Brevo test to my sender address'}
            </button>
            <p role="status" className="wrap-anywhere">{message}</p>
        </form>
    );
}
