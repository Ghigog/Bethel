import type { Metadata, Viewport } from "next";
import "@fontsource/m-plus-rounded-1c/latin-400.css";
import "@fontsource/m-plus-rounded-1c/latin-500.css";
import "@fontsource/m-plus-rounded-1c/latin-700.css";
import "@fontsource/m-plus-rounded-1c/latin-800.css";
import "katex/dist/katex.min.css";
import "./globals.css";
import "@/lib/server/settings";
import { Shell } from "@/components/Shell";
import { msg, uiLanguage, uiLocale } from "@/lib/i18n";

// the page speaks the language chosen in Settings, so none is made ahead of time
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bethel",
  description: msg("Your own university: lessons, exercises and a Viva Voce, built from your files."),
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Bethel", statusBarStyle: "default" },
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6f7" },
    { media: "(prefers-color-scheme: dark)", color: "#161b1f" },
  ],
};

// Apply the saved theme before paint (Light by default, Dark or Match system in Settings).
const THEME = `(function(){try{var t=localStorage.getItem('gu.theme')||'light';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={uiLocale()} data-language={uiLanguage()} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
