'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useId, useRef, useState, type ReactNode } from 'react';
import { DialogClose } from '@/components/ui/dialog';
import { updateNotifications } from '@/lib/actions/auth.actions';
import NotificationFields from './NotificationFields';

export default function NotificationForm({ initial, dialog, children }: {
    initial: NotificationChoices;
    dialog: boolean;
    children: ReactNode;
}) {
    const formId = useId();
    const [saved, setSaved] = useState(initial);
    const [choices, setChoices] = useState(initial);
    const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
    const pending = useRef(false);
    const router = useRouter();
    const pathname = usePathname();
    const dirty = choices.dailyNews !== saved.dailyNews || choices.earnings !== saved.earnings || choices.alerts !== saved.alerts;
    const saving = state === 'saving';

    async function save() {
        if (pending.current) return;
        pending.current = true;
        setState('saving');
        try {
            const result = await updateNotifications(choices);
            if (!result.success) throw new Error();
            setSaved(choices);
            setState('saved');
            // Watchlist displays the current owner's alert email choice.
            if (!dialog || pathname === '/watchlist') router.refresh();
        } catch {
            setState('failed');
        } finally {
            pending.current = false;
        }
    }

    const cancel = "inline-flex min-h-11 items-center justify-center rounded-md border px-3 font-medium hover:bg-muted";
    return (
        <>
            <div className={dialog ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain' : undefined}
                role="region" aria-label="Email choices and activity" tabIndex={dialog ? 0 : undefined}>
                <div className="space-y-4 px-4 py-4 sm:px-6">
                    <fieldset disabled={saving} className="min-w-0">
                        <NotificationFields formId={formId} choices={choices} onChange={next => {
                            setChoices(next);
                            setState('idle');
                        }} />
                    </fieldset>
                    {children}
                </div>
            </div>
            <form id={formId} className={`shrink-0 rounded-b-xl border-t bg-card px-4 pt-3 text-sm sm:px-6 ${dialog
                ? 'pb-4' : 'sticky bottom-0 pb-[max(1rem,env(safe-area-inset-bottom))]'}`}
                onSubmit={event => {
                    event.preventDefault();
                    void save();
                }}>
                <p role="status" className="mb-2 text-muted-foreground">
                    {saving ? 'Saving preferences…' : state === 'saved' ? 'Notification preferences saved' :
                        dirty ? 'Unsaved changes' : 'No unsaved changes'}
                </p>
                {state === 'failed' && <p role="alert" className="mb-2 text-destructive">
                    Could not save preferences. Please try again.
                </p>}
                <div className="flex items-stretch gap-2">
                    {dialog ? <DialogClose type="button" className={cancel}>Cancel</DialogClose>
                        : <Link className={cancel} href="/">Cancel</Link>}
                    <button type="submit" disabled={saving} aria-busy={saving} className="action min-h-11 min-w-0 flex-1 px-2">
                        {saving ? 'Saving…' : state === 'failed' ? 'Retry saving preferences' : 'Save preferences'}
                    </button>
                </div>
            </form>
        </>
    );
}
