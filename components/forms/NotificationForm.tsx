'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { updateNotifications } from '@/lib/actions/auth.actions';
import NotificationFields from './NotificationFields';

export default function NotificationForm({ initial }: { initial: NotificationChoices }) {
    const [saving, setSaving] = useState(false);
    const router = useRouter();

    async function save(data: FormData) {
        setSaving(true);
        try {
            const result = await updateNotifications({
                dailyNews: data.has('dailyNews'),
                earnings: data.has('earnings'),
                alerts: data.has('alerts'),
            });
            if (!result.success) throw new Error();
            toast.success('Notification preferences saved');
            router.refresh();
        } catch {
            toast.error('Could not save preferences. Please try again.');
        } finally {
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
                <button type="submit" className="blue-btn mt-6 w-full">
                    {saving ? 'Saving?' : 'Save preferences'}
                </button>
            </fieldset>
        </form>
    );
}
