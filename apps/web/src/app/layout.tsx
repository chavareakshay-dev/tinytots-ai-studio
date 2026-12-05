import type { Metadata, Viewport } from "next";
import { themeInitScript } from "@/lib/theme";
import { ToastProvider } from "@/components/ui/toast";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import "./globals.css";

const appUrl = process.env.APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "TinyTots AI Studio — Turn ideas into animated stories",
    template: "%s · TinyTots AI Studio",
  },
  description:
    "A local-first, provider-agnostic studio for turning scripts into animated story videos. Zero-budget first: mock providers, SQLite and FFmpeg.",
  applicationName: "TinyTots AI Studio",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "TinyTots",
    statusBarStyle: "default",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/icon-180.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "TinyTots AI Studio",
    title: "TinyTots AI Studio",
    description: "Turn your ideas into animated stories.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF8F4" },
    { media: "(prefers-color-scheme: dark)", color: "#121110" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <ToastProvider>
          {children}
          <ServiceWorkerRegister />
        </ToastProvider>
      </body>
    </html>
  );
}
