import AppearanceMenu from "@/components/AppearanceMenu";
import Link from "next/link";
import NavItems, { MobileMenu } from "@/components/NavItems";
import UserDropdown from "@/components/UserDropdown";
import SearchCommand from "@/components/SearchCommand";
import { StockSenseWordmark } from "@/components/StockSenseBrand";

type HeaderProps =
    | { user: User; admin: boolean; companies?: never }
    | { user?: never; admin?: never; companies: { symbol: string; company: string }[] };

const Header = ({ user, admin, companies }: HeaderProps) => {
    return (
        <header className="sticky top-0 header">
            <div className="workspace header-wrapper">
                <Link href="/" className="flex min-h-11 items-center rounded-sm">
                    <StockSenseWordmark variant="header" />
                </Link>
                <NavItems guest={!user} />
                <div className="ml-auto flex items-center gap-1 text-sm lg:gap-3">
                    <SearchCommand companies={companies} />
                    <AppearanceMenu desktop />
                    {user ? <UserDropdown user={user} admin={admin} /> : <>
                        <Link href="/sign-in" className="flex min-h-11 items-center px-2 font-medium text-foreground hover:text-primary">Sign in</Link>
                        <Link href="/sign-up" className="action hidden min-h-11 items-center px-4 hover:bg-primary-hover md:flex">Create account</Link>
                    </>}
                    <MobileMenu guest={!user} />
                </div>
            </div>
        </header>
    )
}
export default Header
