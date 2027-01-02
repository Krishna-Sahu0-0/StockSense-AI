import Header from '@/components/Header';
import { isAdmin } from '@/lib/admin';

export default function SignedInWorkspace({ user, children }: { user: User; children: React.ReactNode }) {
    return (
        <main className="min-h-screen">
            <Header user={user} admin={isAdmin(user.id)} />
            <div className="workspace py-6 md:py-8">
                {children}
            </div>
        </main>
    );
}
