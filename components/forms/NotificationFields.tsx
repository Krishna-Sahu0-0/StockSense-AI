import { useId } from 'react';
import type { UseFormRegister } from 'react-hook-form';

const options = [
    ['dailyNews', 'Daily market news', 'A daily digest of market headlines and watchlist news.'],
    ['earnings', 'Earnings reminders', 'A reminder one calendar day before a watchlisted company’s expected report, in US Eastern time.'],
    ['alerts', 'Stock alerts', 'Email when a scheduled check detects a crossing for one of your active rules.'],
] as const;

type Props = { register: UseFormRegister<SignUpFormData> } | {
    formId: string;
    choices: NotificationChoices;
    onChange: (choices: NotificationChoices) => void;
};

export default function NotificationFields(props: Props) {
    const id = useId();
    return (
        <fieldset className="min-w-0">
            <legend className="font-semibold text-foreground">Email updates (optional)</legend>
            <div className="mt-1 divide-y">
                {options.map(([name, label, description]) => (
                    <label key={name} className="flex min-h-11 cursor-pointer items-center gap-4 py-3 text-sm">
                        <span className="flex-1">
                            <span id={id + name} className="font-medium text-foreground">{label}</span>
                            <span id={id + name + '-help'} className="mt-1 block text-muted-foreground">{description}</span>
                        </span>
                        <input type="checkbox" className="size-5 shrink-0 scroll-mb-36 accent-primary"
                            aria-labelledby={id + name} aria-describedby={id + name + '-help'}
                            {...('register' in props ? props.register(name) : {
                                name, form: props.formId, checked: props.choices[name],
                                onChange: event => props.onChange({ ...props.choices, [name]: event.target.checked }),
                            })} />
                    </label>
                ))}
            </div>
        </fieldset>
    );
}
