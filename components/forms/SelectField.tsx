import {Label} from "@/components/ui/label";
import {Controller} from "react-hook-form";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"

const SelectField = ({ name, label, placeholder, options, control, error, required = false }: SelectFieldProps) => {
    return (
        <div className="space-y-2">
            <Label htmlFor={name} className="form-label">{label}</Label>

            <Controller
                name={name}
                control={control}
                rules={{
                    required: required ? `Please select ${label.toLowerCase()}` : false,
                }}
                render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id={name} ref={field.ref} aria-invalid={!!error}
                            className="w-full text-base data-[size=default]:h-12 [&>span]:truncate">
                            <SelectValue placeholder={placeholder} />
                        </SelectTrigger>
                        <SelectContent collisionPadding={8} className="w-[var(--radix-select-trigger-width)]">
                            {options.map((option) => (
                                <SelectItem value={option.value} key={option.value} className="min-h-11 whitespace-normal">
                                    {option.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
                    </Select>
                )}
            />
        </div>
    )
}
export default SelectField
