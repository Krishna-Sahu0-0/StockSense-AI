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
import {useRouter} from "next/navigation";
import {Button} from "@/components/ui/button";
import Link from "next/link";
import {Bell, LogOut} from "lucide-react";
import { SearchTrigger } from "@/components/SearchCommand";
import { NAV_ITEMS } from "@/lib/constants";
import { toast } from "sonner";
import {signOut} from "@/lib/actions/auth.actions";

const UserDropdown = ({ user, admin }: {user: User; admin: boolean}) => {
    const router = useRouter();

    const handleSignOut = async () => {
        const result = await signOut();
        if (result.success) router.push("/sign-in");
        else toast.error('Sign out failed');
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button data-account-trigger aria-label="Account menu" variant="ghost" className="flex items-center gap-3 text-gray-300 hover:text-blue-400">
                    <Avatar className="h-8 w-8">
                        <AvatarFallback className="bg-teal-400 text-black text-sm font-bold">
                            {user.name[0]}
                        </AvatarFallback>
                    </Avatar>
                    <div className="hidden lg:flex max-w-48 truncate flex-col items-start">
                        <span className='max-w-full truncate text-base font-medium text-gray-300'>
                            {user.name}
                        </span>
                    </div>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-2rem)] text-gray-300">
                <DropdownMenuLabel>
                    <div className="flex relative items-center gap-3 py-2">
                        <Avatar className="h-10 w-10">
                            <AvatarFallback className="bg-teal-400 text-black text-sm font-bold">
                                {user.name[0]}
                            </AvatarFallback>
                        </Avatar>
                        <div className="flex min-w-0 flex-col">
                            <span className='max-w-full truncate text-base font-medium text-gray-300'>
                                {user.name}
                            </span>
                            <span className="truncate text-sm text-gray-300">{user.email}</span>
                        </div>
                    </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-gray-600"/>
                <DropdownMenuItem asChild>
                    <Link href="/notifications" className="flex items-center gap-2">
                        <Bell className="size-4" /> Notification preferences
                    </Link>
                </DropdownMenuItem>
                {admin && <DropdownMenuItem asChild><Link href="/admin">Administration</Link></DropdownMenuItem>}
                <DropdownMenuItem onClick={handleSignOut} className="text-gray-100 text-md font-medium focus:bg-transparent focus:text-blue-500 transition-colors cursor-pointer">
                    <LogOut className="h-4 w-4 mr-2 hidden sm:block" />
                    Logout
                </DropdownMenuItem>
                <DropdownMenuSeparator className="hidden sm:block bg-gray-600"/>
                <nav className="sm:hidden">
                    {NAV_ITEMS.filter(item => item.href !== '/search').map(item =>
                        <DropdownMenuItem key={item.href} asChild><Link href={item.href}>{item.label}</Link></DropdownMenuItem>)}
                    <DropdownMenuItem asChild>
                        <SearchTrigger />
                    </DropdownMenuItem>
                </nav>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
export default UserDropdown
