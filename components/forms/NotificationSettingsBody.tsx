import type { NotificationSettings } from '@/lib/notification-settings';
import DeliveryCheck from './DeliveryCheck';
import NotificationForm from './NotificationForm';

function QuoteTime({ seconds }: { seconds: number }) {
    const date = new Date(seconds * 1000);
    if (!Number.isSafeInteger(seconds) || seconds <= 0 || !Number.isFinite(date.getTime())) {
        return <span>Quote time unavailable</span>;
    }
    const iso = date.toISOString();
    return <time dateTime={iso}>{iso.slice(0, 19).replace('T', ' ')} UTC</time>;
}

export default function NotificationSettingsBody({ settings, dialog = false }: {
    settings: NotificationSettings;
    dialog?: boolean;
}) {
    const { initial, history, schedule } = settings;
    return (
        <NotificationForm initial={initial} dialog={dialog}>
            <section className="space-y-2 rounded-xl bg-muted p-4 text-sm text-muted-foreground wrap-anywhere">
                <h2 className="font-semibold">Service availability</h2>
                {settings.emailPaused && <p role="status" className="text-warning">
                    Email updates are paused. You can still save your preferences.
                </p>}
                {settings.digestPaused && <p className="text-warning">Daily news emails are paused.</p>}
                <p>{settings.earnings}</p>
                <p>{schedule}</p>
                <p>Saving email choices does not activate schedules.</p>
            </section>
            {settings.canCheckMail && <DeliveryCheck />}
            <section className="text-sm text-muted-foreground">
                <h2 className="mb-2 text-base font-semibold">Recent market alerts</h2>
                {history?.length ? <ul className="divide-y">{history.map(row =>
                    <li key={row.id} className="space-y-1 py-3 wrap-anywhere">
                        <div className="flex flex-wrap justify-between gap-1">
                            <strong className="text-foreground">{row.symbol}</strong>
                            <span>{row.status === 'accepted' ? 'Accepted by email provider' : row.status}</span>
                        </div>
                        <p>{row.kind === 'percent'
                            ? (row.direction === 'above' ? 'Up ' : 'Down ') + row.threshold + '% from previous close'
                            : (row.direction === 'above' ? 'Rose to or above ' : 'Fell to or below ') + row.threshold + ' in quoted currency'}</p>
                        <p>Observed price {row.price}</p>
                        <p className="text-xs">Quote at <QuoteTime seconds={row.quotedAt} /></p>
                    </li>)}</ul>
                    : <p>{history ? 'No alert crossings recorded.' : 'Alert history is temporarily unavailable.'}</p>}
            </section>
        </NotificationForm>
    );
}
