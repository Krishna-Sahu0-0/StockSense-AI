import type { Control, FieldError, FieldPath, FieldValues, RegisterOptions, UseFormRegister } from 'react-hook-form';

declare global {
    type SignInFormData = {
        email: string;
        password: string;
    };

    type NotificationChoices = {
        dailyNews: boolean;
        earnings: boolean;
        alerts: boolean;
    };

    type SignUpFormData = NotificationChoices & {
        fullName: string;
        email: string;
        password: string;
        country: string;
        investmentGoals: string;
        riskTolerance: string;
        preferredIndustry: string;
    };

    type CountrySelectProps = {
        name: 'country';
        label: string;
        control: Control<SignUpFormData>;
        error?: FieldError;
        required?: boolean;
    };

    type FormInputProps<T extends FieldValues> = {
        name: FieldPath<T>;
        label: string;
        placeholder: string;
        hint?: string;
        type?: string;
        autoComplete?: 'current-password' | 'new-password' | 'name' | 'email';
        register: UseFormRegister<T>;
        error?: FieldError;
        validation?: RegisterOptions<T, FieldPath<T>>;
        disabled?: boolean;
        value?: string;
    };

    type Option = {
        value: string;
        label: string;
    };

    type SelectFieldProps = {
        name: 'investmentGoals' | 'riskTolerance' | 'preferredIndustry';
        label: string;
        placeholder: string;
        options: readonly Option[];
        control: Control<SignUpFormData>;
        error?: FieldError;
        required?: boolean;
    };

    type FooterLinkProps = {
        text: string;
        linkText: string;
        href: string;
    };

    type WelcomeEmailData = {
        email: string;
        name: string;
        intro: string;
    };

    type User = {
        id: string;
        name: string;
        email: string;
    };

    type Stock = {
        symbol: string;
        name: string;
        exchange: string;
        type: string;
    };

    type StockWithWatchlistStatus = Stock & {
        isInWatchlist: boolean | null;
    };

    type FinnhubSearchResult = {
        symbol: string;
        description: string;
        displaySymbol?: string;
        type: string;
    };

    type FinnhubSearchResponse = {
        count: number;
        result: FinnhubSearchResult[];
    };

    type StockDetailsPageProps = {
        params: Promise<{
            symbol: string;
        }>;
    };

    type WatchlistButtonProps = {
        intent?: 'save' | 'alert';
        symbol: string;
        isInWatchlist: boolean | null;
        showTrashIcon?: boolean;
        type?: 'button' | 'icon';
    };

    type SelectedStock = {
        symbol: string;
        company: string;
        currentPrice?: number;
    };

    type WatchlistTableProps = {
        watchlist: StockWithData[];
        alerts: Awaited<ReturnType<typeof import('@/lib/actions/alert.actions').listAlerts>> | null;
        empty: React.ReactNode;
        children: React.ReactNode;
    };

    type StockWithData = {
        symbol: string;
        company: string;
        addedAt: Date;
        currentPrice?: number;
        changePercent?: number;
        previousClose?: number;
        quoteStatus: 'available' | 'unavailable' | 'stale';
        quotedAt?: number;
        currency?: string;
        marketCap?: string;
        peRatio?: string;
    };

    type MarketNewsArticle = {
        companySymbols?: string[];
        id: string;
        headline: string;
        summary: string;
        source: string;
        url: string;
        datetime: number;
        category: string;
        related: string;
        image?: string;
    };

    type NewsStatus = 'available' | 'empty' | 'unavailable' | 'stale' | 'rejected';
    type NewsResult = {
        companyStatus?: NewsStatus;
        status: NewsStatus;
        rejected: number;
        expired: number;
        failedFeeds: number;
        source: 'company' | 'general' | 'fallback';
        partial: boolean;
        articles: MarketNewsArticle[];
    };

    type WatchlistNewsProps = {
        news: NewsResult;
    };
}
