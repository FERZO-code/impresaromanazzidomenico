/* Proxy di Next.js (ex middleware): senza sessione valida le pagine di /admin
   rimandano al login. Le API controllano la sessione anche per conto loro:
   questo è solo il primo cancello. */
import { NextResponse } from "next/server";
import { isLoggedIn } from "./lib/auth.js";

export const config = { matcher: ["/admin", "/admin/:path*"] };

export async function proxy(request) {
  const { pathname } = request.nextUrl;
  if (pathname === "/admin/login") return NextResponse.next(); // pagina di accesso
  if (await isLoggedIn(request)) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  return NextResponse.redirect(new URL("/admin/login", request.url), 303);
}
