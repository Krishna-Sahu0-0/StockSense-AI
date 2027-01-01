'use client';

import { useState } from 'react';
import { Controller } from 'react-hook-form';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from '@/components/ui/command';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Check, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import countryList from 'react-select-country-list';

const CountrySelect = ({
                           id,
                           value,
                           onChange,
                       }: {
    id: string;
    value: string;
    onChange: (value: string) => void;
}) => {
    const [open, setOpen] = useState(false);

    // Get country options with flags
    const countries = countryList().getData();

    // Helper function to get flag emoji
    const getFlagEmoji = (countryCode: string) => {
        const codePoints = countryCode
            .toUpperCase()
            .split('')
            .map((char) => 127397 + char.charCodeAt(0));
        return String.fromCodePoint(...codePoints);
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    id={id}
                    variant='outline'
                    role='combobox'
                    aria-expanded={open}
                    className='h-12 w-full justify-between text-base font-normal'
                >
                    {value ? (
                        <span className='flex min-w-0 items-center gap-2'>
              <span>{getFlagEmoji(value)}</span>
              <span className='truncate'>{countries.find((c) => c.value === value)?.label}</span>
            </span>
                    ) : (
                        'Select your country...'
                    )}
                    <ChevronsUpDown className='ml-2 h-4 w-4 shrink-0 opacity-50' />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                className='w-[var(--radix-popover-trigger-width)] p-0'
                align='start'
            >
                <Command label="Search countries">
                    <CommandInput placeholder='Search countries...' />
                    <CommandEmpty className='text-muted-foreground'>
                        No country found.
                    </CommandEmpty>
                    <CommandList className='max-h-60 scrollbar-hide-default'>
                        <CommandGroup>
                            {countries.map((country) => (
                                <CommandItem
                                    key={country.value}
                                    value={`${country.label} ${country.value}`}
                                    onSelect={() => {
                                        onChange(country.value);
                                        setOpen(false);
                                    }}
                                    className='cursor-pointer py-2'
                                >
                                    <Check
                                        className={cn(
                                            'mr-2 h-4 w-4 text-primary',
                                            value === country.value ? 'opacity-100' : 'opacity-0'
                                        )}
                                    />
                                    <span className='flex items-center gap-2'>
                    <span>{getFlagEmoji(country.value)}</span>
                    <span>{country.label}</span>
                  </span>
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
};

export const CountrySelectField = ({
                                       name,
                                       label,
                                       control,
                                       error,
                                       required = false,
                                   }: CountrySelectProps) => {
    return (
        <div className='space-y-2'>
            <Label htmlFor={name} className='form-label'>
                {label}
            </Label>
            <Controller
                name={name}
                control={control}
                rules={{
                    required: required ? `Please select ${label.toLowerCase()}` : false,
                }}
                render={({ field }) => (
                    <CountrySelect id={name} value={field.value} onChange={field.onChange} />
                )}
            />
            {error && <p className='text-sm text-destructive'>{error.message}</p>}
            <p className='text-xs text-muted-foreground'>
                Helps us show market data and news relevant to you.
            </p>
        </div>
    );
};
