import { redirect } from 'next/navigation';
import { getSession } from '@/lib/better-auth/auth';
import NotificationForm from '@/components/forms/NotificationForm';

export default async function NotificationsPage() {
    const session = await getSession();
    if (!session) redirect('/sign-in');

    return (
        <section className="mx-auto max-w-xl rounded-xl border border-gray-600 bg-gray-800 p-6">
            <h1 className="mb-2 text-2xl font-semibold text-white">Notification preferences</h1>
            <p className="mb-6 text-sm">Choose which updates you want by email.</p>
            <NotificationForm initial={session.notifications} />
        </section>
    );
}
