import Link from "next/link";
import NavItems from "@/components/NavItems";
import UserDropdown from "@/components/UserDropdown";
import SearchCommand from "@/components/SearchCommand";
import { StockSenseWordmark } from "@/components/StockSenseBrand";

const Header = ({ user, admin }: { user: User; admin: boolean }) => {
    return (
        <header className="sticky top-0 header">
            <div className="workspace header-wrapper">
                <Link href="/" className="flex rounded-sm">
                    <StockSenseWordmark variant="header" />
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
