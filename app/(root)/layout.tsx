import SignedInWorkspace from '@/components/SignedInWorkspace';
import { getSession } from "@/lib/better-auth/auth";
import {redirect} from "next/navigation";

const Layout = async ({ children }: { children : React.ReactNode }) => {
    const session = await getSession();

    if(!session?.user) redirect('/sign-in');

    return <SignedInWorkspace user={session.user}>{children}</SignedInWorkspace>;
}
export default Layout
