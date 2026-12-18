import type { Metadata, Viewport } from "next";
import { Source_Sans_3 } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const sans = Source_Sans_3({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-sans",
});

const siteUrl = "https://tradequote.faitle.net";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f4c3a",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "TradeQuote – Soumissions et factures pour entrepreneurs du Québec | RBQ, TPS/TVQ",
    template: "%s | TradeQuote",
  },
  description:
    "Soumissions et factures professionnelles en français pour entrepreneurs et gens de métier du Québec : licence RBQ imprimée, TPS 5 % + TVQ 9,975 %, acomptes, historique complet, partage par courriel, agenda, modèle Toiture. Export comptable QuickBooks/Excel avec Pro. Aussi disponible partout au Canada (TPS/TVH/TVP), aux États-Unis et en France (TVA). Gratuit · Pro 19 $/mois (CAD).",
  keywords: [
    "contractor quote software Canada",
    "renovation invoice",
    "soumission rénovation",
    "licence RBQ soumission",
    "facture TPS TVQ",
    "trade invoice GST HST",
    "construction quote generator",
    "deposit invoice Canada",
    "plumber electrician invoice",
    "soumission entrepreneur",
    "HST invoice Ontario",
    "contractor invoice USA sales tax",
    "devis artisan TVA",
    "facture auto-entrepreneur 293 B",
  ],
  authors: [{ name: "TradeQuote" }],
  creator: "TradeQuote",
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
  alternates: {
    canonical: siteUrl,
  },
  openGraph: {
    type: "website",
    locale: "fr_CA",
    alternateLocale: ["en_CA", "en_US", "fr_FR"],
    url: siteUrl,
    siteName: "TradeQuote",
    title: "TradeQuote – Soumissions conformes RBQ avec TPS/TVQ",
    description:
      "Soumissions, acomptes et factures pour gens de métier. Licence RBQ, TPS/TVQ. Aussi disponible partout au Canada, aux États-Unis et en France. Gratuit · Pro 19 $/mois.",
  },
  twitter: {
    card: "summary_large_image",
    title: "TradeQuote – Soumissions et factures pour entrepreneurs",
    description:
      "Décrochez plus de contrats avec des soumissions pro. RBQ · TPS/TVQ · acomptes · Interac.",
  },
  category: "business",
  applicationName: "TradeQuote",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "TradeQuote", statusBarStyle: "default" },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "TradeQuote",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  offers: [
    { "@type": "Offer", price: "0", priceCurrency: "CAD", name: "Free" },
    { "@type": "Offer", price: "19.00", priceCurrency: "CAD", name: "Pro Monthly" },
    { "@type": "Offer", price: "190.00", priceCurrency: "CAD", name: "Pro Yearly" },
  ],
  description:
    "Logiciel de soumissions et factures pour entrepreneurs et gens de métier du Québec (RBQ, TPS/TVQ). Aussi disponible partout au Canada, aux États-Unis et en France.",
  url: siteUrl,
  inLanguage: ["fr-CA", "en-CA", "en-US", "fr-FR"],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr-CA" className={sans.variable}>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className={`${sans.className} font-sans`}>
        {children}
        <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
