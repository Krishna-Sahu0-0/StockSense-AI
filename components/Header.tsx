import Link from "next/link";
import NavItems from "@/components/NavItems";
import UserDropdown from "@/components/UserDropdown";
import SearchCommand from "@/components/SearchCommand";

const Header = ({ user, admin }: { user: User; admin: boolean }) => {
    return (
        <header className="sticky top-0 header">
            <div className="container header-wrapper">
                <Link href="/" className="flex items-center gap-2">
                    <span className="whitespace-nowrap text-lg font-bold text-white lg:text-2xl">StockSense <span className="text-teal-400">AI</span></span>
                </Link>
                <SearchCommand />
                <nav className="hidden sm:block">
                    <NavItems />
                </nav>

                <UserDropdown user={user} admin={admin} />
            </div>
        </header>
    )
}
export default Header
