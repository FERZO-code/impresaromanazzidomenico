/* Next.js: il sito pubblico resta HTML statico in public/ (servito così com'è),
   l'area riservata passa man mano a pagine React in app/admin, le API sono in app/api. */
/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  /* i caratteri del PDF sono letti dal disco: vanno inclusi nella funzione */
  outputFileTracingIncludes: { "/api/pdf": ["./lib/fonts/**"] },
  async redirects() {
    return [
      /* indirizzi della vecchia area riservata */
      { source: "/admin/login.html", destination: "/admin/login", permanent: false },
      { source: "/admin/home.html", destination: "/admin", permanent: false },
      { source: "/admin/index.html", destination: "/admin/preventivo.html", permanent: false },
    ];
  },
  async rewrites() {
    /* la home del sito è public/index.html */
    return { beforeFiles: [{ source: "/", destination: "/index.html" }] };
  },
};
export default nextConfig;
