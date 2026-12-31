'use client';

import { useActionState, type ReactNode } from 'react';
import { saveAdministration } from '@/lib/actions/admin.actions';

export default function AdminForm({ children, operation, version, label }: {
    children: ReactNode; operation: string; version: number; label: string;
}) {
    const [message, action, pending] = useActionState(saveAdministration, '');
    return <form action={action} className="space-y-3">
        <input type="hidden" name="operation" value={operation} />
        <input type="hidden" name="version" value={version} />
        {children}
        <button className="action min-h-12 px-4" disabled={pending}>{pending ? 'Saving…' : label}</button>
        <p role="status" className="text-sm">{message}</p>
    </form>;
}
