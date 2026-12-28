import type { NotificationSettings } from '@/lib/notification-settings';
import DeliveryCheck from './DeliveryCheck';
import NotificationForm from './NotificationForm';

export default function NotificationSettingsBody({ settings, refreshAfterSave = false }: {
    settings: NotificationSettings;
    refreshAfterSave?: boolean;
}) {
    const { initial, history, schedule } = settings;
    return (
        <>
            {settings.emailPaused ? <p role="status" className="mb-4 text-sm">Email updates are paused.
                You can still save your preferences.</p> : settings.digestPaused ?
                <p role="status" className="mb-4 text-sm">Daily news emails are paused.</p> : null}
            {settings.canCheckMail && <DeliveryCheck />}
            <NotificationForm initial={initial} refreshAfterSave={refreshAfterSave} />
            <p className="mt-4 text-sm">Saving email choices does not activate schedules.</p>
            <p className="my-2 text-sm">{settings.earnings}</p>
            <p className="my-2 text-sm">{schedule}</p>
            <h2 className="mt-8 text-xl font-semibold">Recent market alerts</h2>
            {history?.length ? <ul className="divide-y divide-gray-600">{history.map(row =>
                <li key={row.id} className="break-words py-2"><strong>{row.symbol}</strong> {row.direction} {row.threshold}
                    {row.kind === 'percent' ? '% versus previous close' : ' in quoted currency'}
                    {' · Observed price '}{row.price}
                    {' · '}{new Date(row.quotedAt * 1000).toISOString()}{' · '}
                    {row.status === 'accepted' ? 'Accepted by email provider' : row.status}</li>)}</ul>
                : <p>{history ? 'No alert crossings recorded.' : 'Alert history is temporarily unavailable.'}</p>}
        </>
    );
}
