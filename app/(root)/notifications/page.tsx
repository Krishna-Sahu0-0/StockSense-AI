import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, X } from 'lucide-react';
import { loadNotificationSettings } from '@/lib/notification-settings';
import NotificationSettingsBody from '@/components/forms/NotificationSettingsBody';

export default async function NotificationsPage() {
    const settings = await loadNotificationSettings();
    if (!settings) redirect('/sign-in');

    return (
        <div className="mx-auto max-w-2xl">
            <Link href="/" className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm text-primary hover:underline">
                <ArrowLeft aria-hidden className="size-4" /> Back to markets
            </Link>
            <section className="panel">
                <div className="relative border-b p-4 pr-14 sm:p-6 sm:pr-16">
                    <Link href="/" aria-label="Close notification preferences"
                        className="absolute right-2 top-2 grid size-11 place-items-center rounded-md hover:bg-accent">
                        <X className="size-5" aria-hidden />
                    </Link>
                    <h1 className="text-xl font-semibold sm:text-2xl">Notification preferences</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Choose which updates you want by email.</p>
                </div>
                <NotificationSettingsBody settings={settings} />
            </section>
        </div>
    );
}
