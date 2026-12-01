import type { ReactNode } from "react";

/* Layout radice: il sito pubblico è in public/ (HTML statico) e non passa da qui;
   qui passano l'area riservata (app/admin) e la pagina 404. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
