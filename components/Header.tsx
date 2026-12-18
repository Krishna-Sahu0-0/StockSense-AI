import Link from "next/link";
import NavItems from "@/components/NavItems";
import UserDropdown from "@/components/UserDropdown";
import SearchCommand from "@/components/SearchCommand";

const Header = ({ user }: { user: User }) => {
    return (
        <header className="sticky top-0 header">
            <div className="container header-wrapper">
                <Link href="/" className="flex items-center gap-2">
                    <span className="text-2xl font-bold text-white tracking-wider">Arth</span>
                </Link>
                <SearchCommand />
                <nav className="hidden sm:block">
                    <NavItems />
                </nav>

                <UserDropdown user={user} />
            </div>
        </header>
    )
}
export default Header
