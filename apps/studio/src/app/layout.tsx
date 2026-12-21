import type { Metadata, Viewport } from "next";
import "./globals.css";
import { StudioProvider } from "@/lib/store";
import { AppShell } from "@/components/AppShell";

const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF9F7" },
    { media: "(prefers-color-scheme: dark)", color: "#0F1117" },
  ],
};

export const metadata: Metadata = {
  title: "RespLayer Studio — Edit Any Website in Your Browser",
  description:
    "Point, click, and save friendly browser-local edits to any live website. Zero server changes, instant undo, and one switch to view the original site.",
  manifest: `${BASE_PATH}/manifest.webmanifest`,
  appleWebApp: {
    capable: true,
    title: "RespLayer",
    statusBarStyle: "default",
  },
  icons: {
    icon: `${BASE_PATH}/favicon.svg`,
    apple: `${BASE_PATH}/icons/apple-touch-icon.png`,
  },
};

const THEME_INIT_SCRIPT = `
(function(){
  try {
    var raw = localStorage.getItem('resplayer_studio_state_v1');
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && (parsed.theme === 'dark' || parsed.theme === 'light')) {
        document.documentElement.setAttribute('data-theme', parsed.theme);
        return;
      }
    }
    document.documentElement.setAttribute('data-theme', 'light');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <StudioProvider>
          <AppShell>{children}</AppShell>
        </StudioProvider>
      </body>
    </html>
  );
}
