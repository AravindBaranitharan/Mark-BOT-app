import type { Metadata } from "next";
import { Inter, Barlow_Condensed } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthSessionProvider } from "@/components/auth/session-provider";
import { ClarityProvider } from "@/components/clarity-provider";
import { ConditionalLayoutWrapper } from "@/components/layout/conditional-layout-wrapper";
import { TeamProvider } from "@/contexts/team-context";
import { AblyProvider } from "@/contexts/ably-provider";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

// Barlow Condensed Black (900) — closest open match to Wise Sans display font
const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["700", "800", "900"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Mark Bot - Content Production Management",
  description: "Complete management system for digital marketing & content production",
};

export const viewport = {
  width: "device-width" as const,
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${barlowCondensed.variable}`}>
      <body
        className={`antialiased font-sans ${inter.className}`}
        suppressHydrationWarning
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          disableTransitionOnChange
        >
          <AuthSessionProvider>
            <AblyProvider>
            <TeamProvider>
              <ClarityProvider />
              <ConditionalLayoutWrapper>
                {children}
                <Toaster />
              </ConditionalLayoutWrapper>
            </TeamProvider>
            </AblyProvider>
          </AuthSessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
