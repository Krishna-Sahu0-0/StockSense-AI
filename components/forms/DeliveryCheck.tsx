'use client';

import { useActionState } from 'react';
import { requestDeliveryCheck } from '@/lib/actions/delivery-check.actions';

export default function DeliveryCheck() {
    const [message, action, pending] = useActionState(requestDeliveryCheck, '');
    return (
        <form action={action} className="my-4">
            <button type="submit" disabled={pending || Boolean(message)} className="underline disabled:opacity-60">
                {pending ? 'Sending…' : 'Send one Brevo test to my sender address'}
            </button>
            <p role="status">{message}</p>
        </form>
    );
}
