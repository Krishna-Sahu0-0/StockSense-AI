import 'server-only';

// Public display needs documented approval per feed. Server credentials do not grant it.
export const publicDisplay = Object.freeze({
    quotes: false, // Includes the US listing directory for currency verification.
    profiles: false,
    news: false,
});
