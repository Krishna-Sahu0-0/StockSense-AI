import Link from "next/link";
import { getSession } from "@/lib/better-auth/auth";
import {redirect} from "next/navigation";

const Layout = async ({ children }: { children : React.ReactNode }) => {
    const session = await getSession()

    if(session?.user) redirect('/')

    return (
        <main className="auth-layout">
            <section className="auth-left-section scrollbar-hide-default">
                <Link href="/sign-in" className="auth-logo flex items-center">
                    <span className="text-3xl font-bold text-foreground tracking-tight">StockSense <span className="text-primary">AI</span></span>
                </Link>

                <div className="pb-6 lg:pb-8 flex-1">{children}</div>
            </section>

            <aside className="hidden lg:flex flex-1 flex-col justify-center gap-8 bg-card px-16">
                <h2 className="text-4xl font-semibold text-foreground">Follow your companies</h2>
                <ul className="space-y-6 text-lg text-muted-foreground">
                    <li className="border-l-2 border-primary pl-4">Compare price moves and market capitalization.</li>
                    <li className="border-l-2 border-primary pl-4">Read company news alongside AI sentiment and source excerpts.</li>
                    <li className="border-l-2 border-primary pl-4">Choose which watchlist updates reach your inbox.</li>
                </ul>
            </aside>
        </main>
    )
}
export default Layout
