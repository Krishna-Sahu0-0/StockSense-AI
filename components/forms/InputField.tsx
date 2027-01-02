import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { FieldValues } from 'react-hook-form';
import {Label} from "@/components/ui/label";
import {Input} from "@/components/ui/input";

const InputField = <T extends FieldValues>({ name, label, placeholder, hint, type = "text", autoComplete, register, error, validation, disabled, value }: FormInputProps<T>) => {
    const password = type === 'password';
    const [visible, setVisible] = useState(false);
    const field = useRef<HTMLDivElement>(null);
    const selection = useRef<Parameters<HTMLInputElement['setSelectionRange']> | null>(null);

    useEffect(() => {
        if (!password) return;
        const form = field.current?.closest('form');
        const mask = () => setVisible(false);
        form?.addEventListener('reset', mask);
        form?.addEventListener('submit', mask);
        window.addEventListener('pagehide', mask);
        return () => {
            form?.removeEventListener('reset', mask);
            form?.removeEventListener('submit', mask);
            window.removeEventListener('pagehide', mask);
        };
    }, [password]);

    // Some browsers move the caret when type changes. Leave the input ref with React Hook Form.
    function toggleVisibility() {
        const input = field.current?.querySelector('input');
        if (input) {
            selection.current = [input.selectionStart, input.selectionEnd, input.selectionDirection ?? undefined];
        }
        setVisible(current => !current);
    }

    useLayoutEffect(() => {
        if (!selection.current) return;
        field.current?.querySelector('input')?.setSelectionRange(...selection.current);
        selection.current = null;
    }, [visible]);

    const Icon = visible ? EyeOff : Eye;
    return (
        <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <Label htmlFor={name} className="form-label">{label}</Label>
                {hint && <span id={`${name}-hint`} className="text-sm text-muted-foreground">{hint}</span>}
            </div>
            <div ref={field} className="relative">
                <Input
                    type={password && visible ? 'text' : type}
                    autoComplete={autoComplete}
                    inputMode={autoComplete === 'email' ? 'email' : undefined}
                    id={name}
                    aria-invalid={!!error}
                    aria-describedby={error?.message ? `${name}-error` : hint ? `${name}-hint` : undefined}
                    placeholder={placeholder}
                    disabled={disabled}
                    value={value}
                    className={password ? 'h-12 pe-14 [&::-ms-reveal]:hidden' : 'h-12'}
                    {...register(name, validation)}
                />
                {password && (
                    <button
                        type="button"
                        disabled={disabled}
                        aria-label={visible ? 'Hide password' : 'Show password'}
                        className="absolute end-0.5 top-0.5 grid size-11 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                        onPointerDown={event => event.preventDefault()}
                        onClick={toggleVisibility}
                    >
                        <Icon aria-hidden="true" className="size-5" />
                    </button>
                )}
            </div>
            {error?.message && <p role="alert" id={`${name}-error`} className="text-sm text-destructive">{error.message}</p>}
        </div>
    )
}
export default InputField
