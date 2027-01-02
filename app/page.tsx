import GuestMarkets from '@/components/GuestMarkets';
import MarketDashboard from '@/components/MarketDashboard';
import SignedInWorkspace from '@/components/SignedInWorkspace';
import type { AuthQuery } from '@/lib/auth-destination';
import { getSession } from '@/lib/better-auth/auth';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<AuthQuery> }) {
    const session = await getSession().catch(() => undefined);
    if (session?.user) {
        return <SignedInWorkspace user={session.user}><MarketDashboard /></SignedInWorkspace>;
    }
    const { symbol } = await searchParams;
    return <GuestMarkets symbol={typeof symbol === 'string' ? symbol : undefined} sessionUnavailable={session === undefined} />;
}
