# PortfolioWebsite

Chris Fickess's portfolio, served by Cloudflare at https://fickess.starlight-dogfood.me.

The pages are built with [Astro](https://astro.build) into plain HTML. A small Cloudflare Worker handles the two things that need a server: the contact form and the uptime cards.

## Where things are

| Path | What it is |
| --- | --- |
| `src/pages/` | One file per page: Home, Projects, Resume, Observability, Contact |
| `src/components/`, `src/layouts/` | The parts shared by every page, such as the menus and footer |
| `src/data/project-links.js` | Where the Projects page links go |
| `src/scripts/` | Code that runs in the visitor's browser |
| `src/styles/` | `rails.css` is the current design, on top of `legacy-styles.css` |
| `public/` | Files served as they are: images, fonts, the resume, and security headers in `_headers` |
| `worker/` | Server code: `contact.js` emails the form, `uptime.js` reads UptimeRobot |
| `wrangler.jsonc` | Cloudflare settings: address, email sender, rate limit |

## Run it on your computer

Needs Node 22.23.4 or newer. Cloudflare uses the version in `.node-version`.

```bash
npm install
npm run dev       # pages only, reloads as you edit
npm run preview   # the full site with the contact form and uptime cards
npm test          # tests for the server code
```

`npm run preview` doesn't send real email. To fill in the secrets there, put `CONTACT_TO=...` and `UPTIMEROBOT_API_KEY=...` in a file named `.dev.vars` (git ignores it).

## Set up Cloudflare (once)

`starlight-dogfood.me` must be in the same Cloudflare account.

1. **Email sender:** Compute > Email Service > Email Sending > Onboard Domain, and choose `starlight-dogfood.me`. Cloudflare adds the DNS records.
2. **Your inbox:** Compute > Email Service > Email Routing > Destination Addresses. Add the inbox for contact messages and click the link in the email you get.
3. **Check DNS:** if `fickess` already has a record in the domain's DNS settings, delete it. The first deploy creates the right one.
4. **Connect this repository:** Workers & Pages > Create application > GitHub, then choose this repository.
   - Name: `portfoliowebsite` (it must match `wrangler.jsonc`)
   - Production branch: `main`
   - Build command: `npm test && npm run build`
   - Deploy command: `npx wrangler deploy`
   - Builds for other branches: off
5. **Secrets:** in the new Worker's Settings > Variables and Secrets, add these with the type Secret:
   - `CONTACT_TO`: the inbox from step 2
   - `UPTIMEROBOT_API_KEY`: the key from UptimeRobot

After that, every merge to `main` deploys the site. Until the secrets are set, the contact form shows an error and the uptime cards say "Not wired up yet". Everything else works.

## Update the resume

Replace `public/resume/Christopher_Fickess_Resume.pdf`, then run `tools/render-resume-pages.sh` to refresh the page images that phones show.
