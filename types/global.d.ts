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
        type?: string;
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

    type SearchCommandProps = {
        renderAs?: 'button' | 'text';
        label?: string;
        initialStocks: StockWithWatchlistStatus[];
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
        isInWatchlist: boolean;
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
        symbol: string;
        company: string;
        isInWatchlist: boolean;
        showTrashIcon?: boolean;
        type?: 'button' | 'icon';
        onWatchlistChange?: (symbol: string, isAdded: boolean) => void;
    };

    type SelectedStock = {
        symbol: string;
        company: string;
        currentPrice?: number;
    };

    type WatchlistTableProps = {
        watchlist: StockWithData[];
    };

    type StockWithData = {
        symbol: string;
        company: string;
        addedAt: Date;
        currentPrice?: number;
        changePercent?: number;
        quoteStatus: 'available' | 'unavailable' | 'stale';
        quotedAt?: number;
        currency?: string;
        marketCap?: string;
        peRatio?: string;
    };

    type AlertsListProps = {
        alertData: Alert[] | undefined;
    };

    type MarketNewsArticle = {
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

    type NewsResult = {
        status: 'available' | 'empty' | 'unavailable' | 'stale';
        source: 'company' | 'general' | 'fallback';
        partial: boolean;
        articles: MarketNewsArticle[];
    };

    type WatchlistNewsProps = {
        news: NewsResult;
    };

    type AlertData = {
        symbol: string;
        company: string;
        alertName: string;
        alertType: 'upper' | 'lower';
        threshold: string;
    };

    type AlertModalProps = {
        alertId?: string;
        alertData?: AlertData;
        action?: string;
        open: boolean;
        setOpen: (open: boolean) => void;
    };

    type Alert = {
        id: string;
        symbol: string;
        company: string;
        alertName: string;
        currentPrice: number;
        alertType: 'upper' | 'lower';
        threshold: number;
        changePercent?: number;
    };
}
