import Header from "@/components/Header";
import { isAdmin } from '@/lib/admin';
import { getSession } from "@/lib/better-auth/auth";
import {redirect} from "next/navigation";

const Layout = async ({ children }: { children : React.ReactNode }) => {
    const session = await getSession();

    if(!session?.user) redirect('/sign-in');

    const user = {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
    }

    return (
        <main className="min-h-screen text-gray-400">
            <Header user={user} admin={isAdmin(session.user.id)} />

            <div className="container py-10">
                {children}
            </div>
        </main>
    )
}
export default Layout
