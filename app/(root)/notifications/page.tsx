import Link from 'next/link';
import { redirect } from 'next/navigation';
import { X } from 'lucide-react';
import { loadNotificationSettings } from '@/lib/notification-settings';
import NotificationSettingsBody from '@/components/forms/NotificationSettingsBody';

export default async function NotificationsPage() {
    const settings = await loadNotificationSettings();
    if (!settings) redirect('/sign-in');

    return (
        <section className="relative mx-auto max-w-xl panel p-6">
            <Link href="/" aria-label="Close notification preferences" className="absolute right-4 top-4 rounded p-2 text-foreground hover:bg-accent">
                <X className="size-4" aria-hidden />
            </Link>
            <h1 className="mb-2 pr-10 text-2xl font-semibold text-foreground">Notification preferences</h1>
            <p className="mb-6 text-sm">Choose which updates you want by email.</p>
            <NotificationSettingsBody settings={settings} refreshAfterSave />
        </section>
    );
}
