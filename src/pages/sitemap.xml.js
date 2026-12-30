// Builds /sitemap.xml from the pages in this folder, without the account, admin and "not found" pages.
export function GET({ site }) {
  const paths = Object.keys(import.meta.glob(["./**/*.astro", "!./account/**", "!./admin/**", "!./404.astro"])).map((file) => file.replace(/^\./, "").replace(/index\.astro$/, ""));
  const entries = paths.sort().map((path) => `  <url><loc>${new URL(path, site).href}</loc></url>`);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>\n`
  );
}
