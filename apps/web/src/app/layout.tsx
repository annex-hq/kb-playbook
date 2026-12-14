import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "../components/AppShell";
import { messages } from "../messages/en";
import "./globals.css";

// Nothing in the app is public: no page is indexed.
export const metadata: Metadata = {
  title: messages.appName,
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
