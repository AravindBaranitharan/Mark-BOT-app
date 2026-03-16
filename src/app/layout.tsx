import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { AuthSessionProvider } from "@/components/auth/session-provider";
import { ClarityProvider } from "@/components/clarity-provider";
import { ConditionalLayoutWrapper } from "@/components/layout/conditional-layout-wrapper";
import { TeamProvider } from "@/contexts/team-context";
import { AblyProvider } from "@/contexts/ably-provider";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Wynza Digital Marketing - Content Production Management",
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
    <html lang="en" suppressHydrationWarning className={`${poppins.variable} dark`}>
      <body
        className={`antialiased font-sans ${poppins.className}`}
        suppressHydrationWarning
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
      </body>
    </html>
  );
}
