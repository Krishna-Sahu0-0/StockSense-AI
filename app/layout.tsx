import { ConnectionNotice } from '@/components/Recovery';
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
    <html lang="en" className="dark">
      <body className="antialiased">
        <ConnectionNotice />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
