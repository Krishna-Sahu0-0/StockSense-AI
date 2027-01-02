'use client';

import { Monitor, Moon, Sun, SunMoon } from 'lucide-react';
import { useTheme } from 'next-themes';
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup,
    DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const choices = [
    { value: 'dark', label: 'Dark', Icon: Moon },
    { value: 'light', label: 'Light', Icon: Sun },
    { value: 'system', label: 'System', Icon: Monitor },
];

// Radix mounts the options only when the menu opens, after hydration.
export function AppearanceOptions() {
    const { theme, setTheme } = useTheme();
    return (
        <>
            <DropdownMenuLabel className="text-xs text-muted-foreground">Appearance</DropdownMenuLabel>
            <DropdownMenuRadioGroup aria-label="Appearance" value={theme} onValueChange={setTheme}>
                {choices.map(({ value, label, Icon }) => (
                    <DropdownMenuRadioItem key={value} value={value}
                        className="min-h-11 cursor-pointer gap-3 data-[state=checked]:font-semibold data-[state=checked]:text-primary">
                        <Icon aria-hidden className="size-4" />{label}
                    </DropdownMenuRadioItem>
                ))}
            </DropdownMenuRadioGroup>
        </>
    );
}

export default function AppearanceMenu({ desktop = false }: { desktop?: boolean }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger aria-label="Appearance" title="Appearance"
                className={desktop ? 'header-icon hidden md:grid' : 'header-icon'}>
                <SunMoon aria-hidden className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="z-60 w-44">
                <AppearanceOptions />
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
