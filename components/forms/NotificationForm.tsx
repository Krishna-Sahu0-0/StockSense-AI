'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { updateNotifications } from '@/lib/actions/auth.actions';
import NotificationFields from './NotificationFields';

export default function NotificationForm({ initial, refreshAfterSave }: {
    initial: NotificationChoices;
    refreshAfterSave: boolean;
}) {
    const [saving, setSaving] = useState(false);
    const [failed, setFailed] = useState(false);
    const pending = useRef(false);
    const router = useRouter();

    async function save(data: FormData) {
        if (pending.current) return;
        pending.current = true;
        setSaving(true);
        setFailed(false);
        try {
            const result = await updateNotifications({
                dailyNews: data.has('dailyNews'),
                earnings: data.has('earnings'),
                alerts: data.has('alerts'),
            });
            if (!result.success) throw new Error();
            toast.success('Notification preferences saved');
            if (refreshAfterSave) router.refresh();
        } catch {
            setFailed(true);
        } finally {
            pending.current = false;
            setSaving(false);
        }
    }

    return (
        <form onSubmit={event => {
            event.preventDefault();
            void save(new FormData(event.currentTarget));
        }}>
            <fieldset disabled={saving}>
                <NotificationFields initial={initial} />
                <button type="submit" className="action min-h-12 mt-6 w-full">
                    {saving ? 'Saving…' : failed ? 'Retry saving preferences' : 'Save preferences'}
                </button>
            </fieldset>
            {failed && <p role="alert" className="mt-2 text-sm text-destructive">
                Could not save preferences. Please try again.
            </p>}
        </form>
    );
}
