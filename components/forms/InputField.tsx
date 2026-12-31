import type { FieldValues } from 'react-hook-form';
import {Label} from "@/components/ui/label";
import {Input} from "@/components/ui/input";

const InputField = <T extends FieldValues>({ name, label, placeholder, type = "text", register, error, validation, disabled, value }: FormInputProps<T>) => {
    return (
        <div className="space-y-2">
            <Label htmlFor={name} className="form-label">
                {label}
            </Label>
            <Input
                type={type}
                id={name}
                placeholder={placeholder}
                disabled={disabled}
                value={value}
                className="h-12"
                {...register(name, validation)}
            />
            {error && <p className="text-sm text-destructive">{error.message}</p>}
        </div>
    )
}
export default InputField
