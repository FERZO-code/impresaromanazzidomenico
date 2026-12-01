import type { Metadata } from "next";
import Login06 from "@/components/ui/login-3";
import "@/components/ui/login.css";

export const metadata: Metadata = { title: "Accesso" };

/* Pagina di accesso: il modulo funziona anche senza JavaScript (è già nell'HTML del server). */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  return <div className="g-body l-body">
    <Login06 logo="/assets/img/brand/logo-rd.png" errore={q.errore !== undefined} uscito={q.uscito !== undefined} />
  </div>;
}
