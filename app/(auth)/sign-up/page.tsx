'use client';

import NotificationFields from '@/components/forms/NotificationFields';
import {useForm} from "react-hook-form";
import AuthForm from '@/components/forms/AuthForm';
import InputField from "@/components/forms/InputField";
import SelectField from "@/components/forms/SelectField";
import {INVESTMENT_GOALS, PREFERRED_INDUSTRIES, RISK_TOLERANCE_OPTIONS} from "@/lib/constants";
import {CountrySelectField} from "@/components/forms/CountrySelectField";
import FooterLink from "@/components/forms/FooterLink";
import {signUpWithEmail} from "@/lib/actions/auth.actions";

const SignUp = () => {
    const {
        register,
        handleSubmit,
        control,
        formState: { errors },
    } = useForm<SignUpFormData>({
        defaultValues: {
            fullName: '',
            email: '',
            password: '',
            country: 'US',
            investmentGoals: 'Growth',
            riskTolerance: 'Medium',
            preferredIndustry: 'Technology',
            dailyNews: false,
            earnings: false,
            alerts: false,
        },
        mode: 'onBlur'
    });

    return (
        <>
            <h1 className="form-title">Create your account</h1>

            <AuthForm mode="signUp" handleSubmit={handleSubmit} submit={signUpWithEmail}>
                <InputField
                    name="fullName"
                    autoComplete="name"
                    label="Full Name"
                    hint="2–100 characters"
                    placeholder="Your full name"
                    register={register}
                    error={errors.fullName}
                    validation={{ required: 'Full name is required', minLength: { value: 2, message: 'Use at least 2 characters' } }}
                />

                <InputField
                    name="email"
                    autoComplete="email"
                    label="Email"
                    placeholder="you@example.com"
                    register={register}
                    error={errors.email}
                    validation={{ required: 'Email address is required', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address' } }}
                />

                <InputField
                    name="password"
                    label="Password"
                    placeholder="Create a password"
                    hint="8–128 characters"
                    type="password"
                    autoComplete="new-password"
                    register={register}
                    error={errors.password}
                    validation={{ required: 'Password is required', minLength: { value: 8, message: 'Use at least 8 characters' } }}
                />

                <CountrySelectField
                    name="country"
                    label="Country"
                    control={control}
                    error={errors.country}
                    required
                />

                <SelectField
                    name="investmentGoals"
                    label="Investment Goals"
                    placeholder="Select your investment goal"
                    options={INVESTMENT_GOALS}
                    control={control}
                    error={errors.investmentGoals}
                    required
                />

                <SelectField
                    name="riskTolerance"
                    label="Risk Tolerance"
                    placeholder="Select your risk level"
                    options={RISK_TOLERANCE_OPTIONS}
                    control={control}
                    error={errors.riskTolerance}
                    required
                />

                <SelectField
                    name="preferredIndustry"
                    label="Preferred Industry"
                    placeholder="Select your preferred industry"
                    options={PREFERRED_INDUSTRIES}
                    control={control}
                    error={errors.preferredIndustry}
                    required
                />

                <div className="rounded-xl border bg-card p-4">
                    <NotificationFields register={register} />
                </div>
            </AuthForm>
            <FooterLink text="Already have an account?" linkText="Sign in" href="/sign-in" />
        </>
    )
}
export default SignUp;
