import { defineConfig } from "astro/config";

// Static output: every page is built to plain HTML in dist/, which
// Cloudflare serves. The only server code is worker/ (see wrangler.jsonc).
export default defineConfig({
  // The public address, used for canonical links, sitemap.xml and robots.txt.
  // When it changes, change the route in wrangler.jsonc too.
  site: "https://fickess.starlight-dogfood.me",
  trailingSlash: "always",
  build: {
    format: "directory",
  },
  vite: {
    build: {
      // Never inline small scripts or styles into the HTML: the
      // Content-Security-Policy in public/_headers only allows separate files.
      assetsInlineLimit: 0,
    },
  },
});
