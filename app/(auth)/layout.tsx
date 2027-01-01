import Link from "next/link";
import { StockSenseMark, StockSenseWordmark } from "@/components/StockSenseBrand";
import { getSession } from "@/lib/better-auth/auth";
import {redirect} from "next/navigation";

const Layout = async ({ children }: { children : React.ReactNode }) => {
    const session = await getSession()

    if(session?.user) redirect('/')

    return (
        <main className="auth-layout">
            <section className="auth-left-section">
                <Link href="/sign-in" className="auth-logo flex rounded-sm">
                    <StockSenseWordmark variant="auth" />
                </Link>

                {children}
            </section>

            <aside aria-hidden="true" className="auth-art">
                <svg viewBox="-320 -320 640 640" fill="none" stroke="currentColor" className="absolute w-full text-primary/20">
                    <circle r="128" />
                    <circle r="162" strokeDasharray="1 7" strokeWidth="3" />
                    <circle r="256" opacity=".4" />
                    {[0, 180].map(angle => (
                        <g key={angle} transform={`rotate(${angle})`}>
                            <path d="M-296 0H-128M0-296V-128" strokeDasharray="4 8" />
                            <path d="M-6-256H6M-256-6V6" strokeWidth="2" />
                            <g transform="translate(-240 -56)">
                                <path d="M0-32v60M36-84V16M72-124v68M108-172v84" />
                                <rect x="-8" y="-16" width="16" height="32" rx="3" />
                                <rect x="28" y="-64" width="16" height="56" rx="3" fill="currentColor" />
                                <rect x="64" y="-104" width="16" height="36" rx="3" />
                                <rect x="100" y="-152" width="16" height="44" rx="3" fill="currentColor" />
                            </g>
                        </g>
                    ))}
                </svg>
                <StockSenseMark size={160} />
            </aside>
        </main>
    )
}
export default Layout
