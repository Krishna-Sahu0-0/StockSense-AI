'use client';

import { useForm } from 'react-hook-form';
import AuthForm from '@/components/forms/AuthForm';
import InputField from '@/components/forms/InputField';
import FooterLink from '@/components/forms/FooterLink';
import {signInWithEmail} from "@/lib/actions/auth.actions";

const SignIn = () => {
    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<SignInFormData>({
        defaultValues: {
            email: '',
            password: '',
        },
        mode: 'onBlur',
    });

    return (
        <>
            <h1 className="form-title">Sign in</h1>

            <AuthForm mode="signIn" handleSubmit={handleSubmit} submit={signInWithEmail}>
                <InputField
                    name="email"
                    autoComplete="email"
                    label="Email"
                    placeholder="you@example.com"
                    register={register}
                    error={errors.email}
                    validation={{ required: 'Email is required', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address' } }}
                />

                <InputField
                    name="password"
                    label="Password"
                    placeholder="Enter your password"
                    type="password"
                    autoComplete="current-password"
                    register={register}
                    error={errors.password}
                    validation={{ required: 'Password is required', minLength: { value: 8, message: 'Use at least 8 characters' } }}
                />
            </AuthForm>
            <FooterLink text="Don't have an account?" linkText="Create account" href="/sign-up" />
        </>
    );
};
export default SignIn;
