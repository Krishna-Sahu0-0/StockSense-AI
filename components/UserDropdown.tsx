'use client';

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {Button} from "@/components/ui/button";
import Link from "next/link";
import {Bell, LogOut} from "lucide-react";
import { toast } from "sonner";
import {signOut} from "@/lib/actions/auth.actions";
import NotificationDialog from "@/components/NotificationDialog";

const UserDropdown = ({ user, admin }: {user: User; admin: boolean}) => {
    const pathname = usePathname();
    const [notificationsOpen, setNotificationsOpen] = useState(false);
    const [logout, setLogout] = useState<'ready' | 'pending' | 'failed'>('ready');
    const accountTrigger = useRef<HTMLButtonElement>(null);
    const openingNotifications = useRef(false);

    // Recheck the server session before showing a restored private document.
    useEffect(() => {
        const hide = (event: PageTransitionEvent) => {
            if (event.persisted) document.documentElement.hidden = true;
        };
        const restore = (event: PageTransitionEvent) => {
            if (event.persisted) window.location.reload();
        };
        window.addEventListener('pagehide', hide);
        window.addEventListener('pageshow', restore);
        return () => {
            window.removeEventListener('pagehide', hide);
            window.removeEventListener('pageshow', restore);
        };
    }, []);

    const handleSignOut = async () => {
        if (logout === 'pending') return;
        setLogout('pending');
        const result = await signOut().catch(() => null);
        if (result?.success) {
            window.location.replace("/sign-in");
            return;
        }
        setLogout('failed');
        toast.error('Could not confirm logout. Check your connection and retry.');
    }

    return (
        <>
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button ref={accountTrigger} data-account-trigger aria-label="Account menu" variant="ghost" className="h-11 min-w-11 gap-3 px-1.5 text-muted-foreground hover:text-primary-hover lg:px-3">
                    <Avatar className="h-8 w-8">
                        <AvatarFallback className="bg-primary text-primary-foreground text-sm font-bold">
                            {user.name[0]}
                        </AvatarFallback>
                    </Avatar>
                    <div className="hidden lg:flex max-w-48 truncate flex-col items-start">
                        <span className='max-w-full truncate text-base font-medium text-muted-foreground'>
                            {user.name}
                        </span>
                    </div>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" collisionPadding={12} sideOffset={8}
                className="z-60 w-64 max-w-[calc(100vw-2rem)] text-muted-foreground [&_[role=menuitem]]:min-h-11"
                onCloseAutoFocus={event => {
                    if (!openingNotifications.current) return;
                    event.preventDefault();
                    openingNotifications.current = false;
                    setNotificationsOpen(true);
                }}>
                <DropdownMenuLabel>
                    <div className="flex relative items-center gap-3 py-2">
                        <Avatar className="h-10 w-10">
                            <AvatarFallback className="bg-primary text-primary-foreground text-sm font-bold">
                                {user.name[0]}
                            </AvatarFallback>
                        </Avatar>
                        <div className="flex min-w-0 flex-col">
                            <span className='max-w-full truncate text-base font-medium text-muted-foreground'>
                                {user.name}
                            </span>
                            <span className="truncate text-sm text-muted-foreground">{user.email}</span>
                        </div>
                    </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator/>
                {pathname !== "/notifications" && <DropdownMenuItem aria-haspopup="dialog" onSelect={() => {
                    openingNotifications.current = true;
                }}>
                    <Bell className="size-4" /> Notification preferences
                </DropdownMenuItem>}
                {admin && <DropdownMenuItem asChild><Link href="/admin" prefetch={false}>Administration</Link></DropdownMenuItem>}
                <DropdownMenuItem disabled={logout === 'pending'} onSelect={event => {
                    event.preventDefault();
                    void handleSignOut();
                }} className="text-foreground text-sm font-medium focus:text-primary transition-colors cursor-pointer">
                    <LogOut className="h-4 w-4 mr-2 hidden sm:block" />
                    {logout === 'pending' ? 'Signing out…' : 'Logout'}
                </DropdownMenuItem>
                {logout === 'failed' && <p role="alert" className="px-2 py-2 text-sm text-loss">
                    Logout unconfirmed. Reconnect and select Logout again.
                </p>}
            </DropdownMenuContent>
        </DropdownMenu>
        <NotificationDialog open={notificationsOpen} onOpenChange={setNotificationsOpen}
            restoreFocus={() => accountTrigger.current?.focus({ preventScroll: true })} />
        </>
    )
}
export default UserDropdown
