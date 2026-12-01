import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

/* Tutte le pagine dell'area riservata: stessi stili delle pagine non ancora portate
   (public/assets/css/admin.css), installabile come app, mai indicizzata. */
export const metadata: Metadata = {
  title: { default: "Area riservata | Romanazzi Domenico", template: "%s | Romanazzi Domenico" },
  robots: { index: false, follow: false },
  manifest: "/admin.webmanifest",
  icons: { icon: "/assets/img/brand/logo-rd.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Romanazzi", statusBarStyle: "black" },
};
export const viewport: Viewport = { themeColor: "#143039", viewportFit: "cover", width: "device-width", initialScale: 1 };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700&family=Barlow:wght@400;700&display=swap" precedence="default" />
    <link rel="stylesheet" href="/assets/css/admin.css?v=48" precedence="default" />
    {children}
  </>;
}
