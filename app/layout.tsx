import { ConnectionNotice } from '@/components/Recovery';
import { ThemeProvider } from "next-themes";
import type { Metadata } from "next";
import { Toaster } from "@/components/ui/sonner"
import "./globals.css";

export const metadata: Metadata = {
  title: "StockSense AI",
  description: "Follow company news, build a watchlist and manage scheduled stock alerts with StockSense AI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        {/* The pre-paint script changes only the theme attribute on html. */}
        <ThemeProvider attribute="data-theme" storageKey="stocksense-appearance" defaultTheme="dark"
          enableSystem enableColorScheme={false} disableTransitionOnChange>
          <ConnectionNotice />
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
