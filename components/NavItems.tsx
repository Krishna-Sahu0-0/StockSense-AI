'use client'

import { AppearanceOptions } from "@/components/AppearanceMenu";
import {NAV_ITEMS} from "@/lib/constants";
import Link from "next/link";
import {usePathname} from "next/navigation";
import { useEffect, useState } from "react";
import { Bookmark, ChartNoAxesColumn, Menu, UserPlus } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

function useDestinations(guest: boolean) {
    const pathname = usePathname();
    return NAV_ITEMS.map(({ href, label }) => ({
        label,
        href: guest && href === '/watchlist' ? '/sign-in?intent=watchlist' : href,
        active: pathname === href || (href === '/' && pathname.startsWith('/stocks/')),
        Icon: href === '/' ? ChartNoAxesColumn : Bookmark,
    }));
}

export default function NavItems({ guest }: { guest: boolean }) {
    const destinations = useDestinations(guest);
    return (
        <nav aria-label="Main" className="hidden gap-4 lg:gap-6 self-stretch font-medium md:flex">
            {destinations.map(({ href, label, active }) => (
                <Link key={href} href={href} aria-current={active ? 'page' : undefined}
                    className="flex items-center border-b-2 border-transparent pt-0.5 transition-colors hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary">
                    {label}
                </Link>
            ))}
        </nav>
    );
}

export function MobileMenu({ guest }: { guest: boolean }) {
    const destinations = useDestinations(guest);
    const [open, setOpen] = useState(false);
    useEffect(() => {
        if (!open) return;
        // Portalled content stays visible when the trigger crosses the desktop breakpoint.
        const desktop = window.matchMedia('(min-width: 48rem)');
        const close = () => setOpen(false);
        desktop.addEventListener('change', close);
        return () => desktop.removeEventListener('change', close);
    }, [open]);
    return (
        <DropdownMenu open={open} onOpenChange={setOpen}>
            <DropdownMenuTrigger aria-label="Navigation menu" className="header-icon md:hidden">
                <Menu aria-hidden className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="z-60 w-56">
                {destinations.map(({ href, label, active, Icon }) => (
                    <DropdownMenuItem key={href} asChild className="min-h-11 gap-3 aria-[current=page]:font-semibold aria-[current=page]:text-primary">
                        <Link href={href} aria-current={active ? 'page' : undefined}>
                            <Icon aria-hidden />{label}
                            {active && <span className="ml-auto size-2 rounded-full bg-primary" />}
                        </Link>
                    </DropdownMenuItem>
                ))}
                {guest && <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild className="min-h-11 gap-3">
                        <Link href="/sign-up"><UserPlus aria-hidden />Create account</Link>
                    </DropdownMenuItem>
                </>}
                <DropdownMenuSeparator />
                <AppearanceOptions />
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
