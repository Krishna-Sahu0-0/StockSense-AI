import { NEWS_SUMMARY_EMAIL_TEMPLATE, WELCOME_EMAIL_TEMPLATE } from '@/lib/nodemailer/templates';

export type Mail = { to: string; subject: string; text: string; html: string };

export function renderWelcome({ email, name, intro }: WelcomeEmailData): Mail {
    const escaped = (name || 'there').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return {
        to: email,
        subject: 'Welcome to Arth',
        text: 'Thanks for joining Arth.',
        html: WELCOME_EMAIL_TEMPLATE.replace(/{{(name|intro)}}/g, (_, field) =>
            field === 'name' ? escaped : intro),
    };
}

export function renderNews({ email, date, newsContent }: {
    email: string; date: string; newsContent: string;
}): Mail {
    return {
        to: email,
        subject: 'Market news summary - ' + date,
        text: "Today's market news summary from Arth.",
        html: NEWS_SUMMARY_EMAIL_TEMPLATE.replace(/{{(date|newsContent)}}/g, (_, field) =>
            field === 'date' ? date : newsContent),
    };
}
