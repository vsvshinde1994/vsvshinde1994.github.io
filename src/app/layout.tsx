import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { portfolio } from "@/data/portfolio";
import { QueryProvider } from "@/components/QueryProvider";
import { PortfolioPreviewProvider } from "@/components/PortfolioPreviewProvider";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: portfolio.profile.siteTitle,
  description: portfolio.profile.siteDescription,
  authors: [{ name: portfolio.profile.name }],
  openGraph: {
    title: portfolio.profile.siteTitle,
    description: portfolio.profile.siteDescription,
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: portfolio.profile.siteTitle,
    description: portfolio.profile.siteDescription,
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#060711" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7fc" },
  ],
};

// Default to dark futuristic theme unless user explicitly chose light
const themeInitScript = `
(function() {
  try {
    var stored = localStorage.getItem('theme');
    if (stored === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${plusJakarta.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen antialiased">
        <QueryProvider>
          <PortfolioPreviewProvider>{children}</PortfolioPreviewProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
