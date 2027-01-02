import AuthPage, { type AuthPageProps } from '../AuthPage';
import Form from './Form';

export default function Page({ searchParams }: AuthPageProps) {
    return <AuthPage searchParams={searchParams} register={false} Form={Form} />;
}
