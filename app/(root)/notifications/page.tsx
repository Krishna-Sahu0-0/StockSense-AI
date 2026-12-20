import { pollMinutes } from '@/lib/alert-polling';
import { alertHistory } from '@/lib/inngest/alert-delivery';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/better-auth/auth';
import NotificationForm from '@/components/forms/NotificationForm';

export default async function NotificationsPage() {
    const session = await getSession();
    if (!session) redirect('/sign-in');
    const history = await alertHistory(session.user.id).catch(() => null);

    return (
        <section className="mx-auto max-w-xl rounded-xl border border-gray-600 bg-gray-800 p-6">
            <h1 className="mb-2 text-2xl font-semibold text-white">Notification preferences</h1>
            <p className="mb-6 text-sm">Choose which updates you want by email.</p>
            <NotificationForm initial={session.notifications} />
            <h2 className="mt-8 text-xl font-semibold">Recent market alerts</h2>
            <p className="my-2 text-sm">{process.env.ALERT_SCHEDULE_ENABLED === 'true'
                ? `Eligible symbols are checked on a ${pollMinutes()}-minute schedule during configured market sessions. Provider limits can delay a check.`
                : 'Scheduled alert checks are disabled.'}</p>
            {history?.length ? <ul className="divide-y divide-gray-600">{history.map(row =>
                <li key={row.id} className="py-2"><strong>{row.symbol}</strong> {row.direction} {row.threshold}
                    {row.kind === 'percent' ? '% versus previous close' : ' in quoted currency'}
                    {' · Observed price '}{row.price}
                    {' · '}{new Date(row.quotedAt * 1000).toISOString()}{' · '}
                    {row.status === 'accepted' ? 'Accepted by email provider' : row.status}</li>)}</ul>
                : <p>{history ? 'No alert crossings recorded.' : 'Alert history is temporarily unavailable.'}</p>}
        </section>
    );
}
