import AppearanceMenu from '@/components/AppearanceMenu';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { redirect } from 'next/navigation';
import { StockSenseWordmark } from '@/components/StockSenseBrand';
import FooterLink from '@/components/forms/FooterLink';
import { getSession } from '@/lib/better-auth/auth';
import { resolveDestination, type AuthQuery } from '@/lib/auth-destination';

export type AuthPageProps = { searchParams: Promise<AuthQuery> };

// Keep the session guard at the page boundary where Next supplies searchParams.
export default async function AuthPage({ searchParams, register, Form }: AuthPageProps & {
    register: boolean;
    Form: React.ComponentType<{ destination: string }>;
}) {
    const { destination, context } = resolveDestination(await searchParams);
    if ((await getSession())?.user) redirect(destination);

    return (
        <>
            <div className="mb-6 flex items-center justify-between gap-2 lg:mb-10">
                <Link href="/" className="flex rounded-sm">
                    <StockSenseWordmark variant="auth" />
                </Link>
                <AppearanceMenu />
            </div>
            <Form destination={destination} />
            {register
                ? <FooterLink text="Already have an account?" linkText="Sign in" href={'/sign-in' + context} />
                : <FooterLink text="Don't have an account?" linkText="Create account" href={'/sign-up' + context} />}
            <Link href="/" className="mx-auto flex min-h-11 w-fit items-center gap-2 text-sm text-muted-foreground hover:text-primary">
                <ArrowLeft aria-hidden className="size-4" /> Back to markets
            </Link>
        </>
    );
}
