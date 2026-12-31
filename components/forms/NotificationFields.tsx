import type { UseFormRegister } from 'react-hook-form';

const options = [
    ['dailyNews', 'Daily market news'],
    ['earnings', 'Earnings reminders'],
    ['alerts', 'Stock alerts'],
] as const;

type Props = {
    register?: UseFormRegister<SignUpFormData>;
    initial?: NotificationChoices;
};

export default function NotificationFields({ register, initial }: Props) {
    return (
        <fieldset className="space-y-3">
            <legend className="form-label">Email updates (optional)</legend>
            {options.map(([name, label]) => (
                <label key={name} className="flex cursor-pointer items-center gap-3 text-sm text-foreground">
                    <input type="checkbox" className="size-4 accent-primary" defaultChecked={initial?.[name]}
                        {...(register ? register(name) : { name })} />
                    {label}
                </label>
            ))}
            <p className="text-xs text-muted-foreground">
                Stock alerts email you about crossings observed during scheduled market checks.
                Earnings reminders cover watchlisted companies one calendar day ahead in US Eastern time when enabled.
            </p>
        </fieldset>
    );
}
