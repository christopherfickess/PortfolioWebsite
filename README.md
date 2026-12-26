# PortfolioWebsite

Chris Fickess's portfolio, served by Cloudflare at https://fickess.starlight-dogfood.me.

The pages are built with [Astro](https://astro.build) into plain HTML. A small Cloudflare Worker handles the things that need a server: the contact form, and the uptime cards and Cloudflare numbers on the Observability page.

## Where things are

| Path | What it is |
| --- | --- |
| `src/pages/` | One file per page: Home, Projects, Resume, Observability, Contact |
| `src/components/`, `src/layouts/` | The parts shared by every page, such as the menus and footer |
| `src/data/project-links.js` | Where the Projects page links go |
| `src/scripts/` | Code that runs in the visitor's browser |
| `src/styles/` | `rails.css` is the current design, on top of `legacy-styles.css` |
| `public/` | Files served as they are: images, fonts, the resume, and security headers in `_headers` |
| `worker/` | Server code: `contact.js` emails the form, `uptime.js` reads UptimeRobot, `metrics.js` reads Cloudflare's numbers for this site and the travel site |
| `wrangler.jsonc` | Cloudflare settings: address, email sender, rate limit |
| `.github/workflows/deploy.yml` | The pipeline that sets up Cloudflare and deploys |
| `tools/setup-cloudflare.mjs` | The setup step of that pipeline |

## Run it on your computer

Needs Node 22.23.4 or newer. Cloudflare uses the version in `.node-version`.

```bash
npm install
npm run dev       # pages only, reloads as you edit
npm run preview   # the full site with the contact form and live data
npm test          # tests for the server code
```

`npm run preview` doesn't send real email. To fill in the secrets there, put `CONTACT_TO=...` and `UPTIMEROBOT_API_KEY=...` in a file named `.dev.vars` (git ignores it).

## Set up Cloudflare (once)

Pick one of the two ways below. The pipeline is the easier one. Both need `starlight-dogfood.me` to be in your Cloudflare account.

### With the pipeline (recommended)

The pipeline in `.github/workflows/deploy.yml` does the setup and the deploys. It needs four things from you:

1. **Create a Cloudflare API token.** Open [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_routes%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22dns%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22zone%22%2C%22type%22%3A%22read%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&accountId=%2A&zoneId=all&name=PortfolioWebsite%20deploy), which fills in the first five permissions, and add the last two yourself. Under Zone Resources, choose only `starlight-dogfood.me`.

   | Scope | Permission | Access | Why |
   | --- | --- | --- | --- |
   | Account | Workers Scripts | Edit | Deploy the site |
   | Account | Account Settings | Read | Deploy the site |
   | Zone | Workers Routes | Edit | Connect the address |
   | Zone | DNS | Edit | Add DNS records |
   | Zone | Zone | Read | Find the domain |
   | Account | **Email Sending** | Edit | Turn on the contact form's sender |
   | Account | **Email Routing Addresses** | Edit | Register your inbox |

2. **Create a second token for the Cloudflare numbers.** Open [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22account_analytics%22%2C%22type%22%3A%22read%22%7D%5D&accountId=%2A&zoneId=all&name=PortfolioWebsite%20analytics), which fills in its only permission, Account Analytics: Read. It can't change anything, so the site never holds the token from step 1.
3. **Add four secrets** in [this repository's Actions secrets](https://github.com/christopherfickess/PortfolioWebsite/settings/secrets/actions):
   - `CLOUDFLARE_API_TOKEN`: the token from step 1
   - `CONTACT_TO`: the inbox for contact form messages
   - `UPTIMEROBOT_API_KEY`: the key from UptimeRobot
   - `CLOUDFLARE_ANALYTICS_TOKEN`: the token from step 2
4. **Run it, then confirm your inbox.** Merging to `main` starts the pipeline, or use **Run workflow** on the [Deploy page](https://github.com/christopherfickess/PortfolioWebsite/actions/workflows/deploy.yml). Cloudflare emails you a link: click it once.

After that, every merge to `main` deploys the site. To change a secret, update it in GitHub and run the pipeline again.

Each merge also updates the other open pull requests with the new `main` (`.github/workflows/update-pull-requests.yml`). If one conflicts, that run shows a warning and leaves it for you.

The first deploy creates the DNS record for `fickess.starlight-dogfood.me`, and replaces one if it already exists. If `CONTACT_TO`, `UPTIMEROBOT_API_KEY` or `CLOUDFLARE_ANALYTICS_TOKEN` is missing, or an email step fails, the site still deploys and the run shows a warning that says what to fix.

### Manually

Everything is done in the Cloudflare dashboard, and Cloudflare deploys the site instead of GitHub.

1. **Turn the pipeline off**, so the site isn't deployed twice: on the [Deploy page](https://github.com/christopherfickess/PortfolioWebsite/actions/workflows/deploy.yml), open the **...** menu and choose **Disable workflow**. This also stops its tests on pull requests.
2. **Email sender:** Compute > Email Service > Email Sending > Onboard Domain, and choose `starlight-dogfood.me`. Cloudflare adds the DNS records.
3. **Your inbox:** Compute > Email Service > Email Routing > Destination Addresses. Add the inbox for contact messages and click the link in the email you get.
4. **Check DNS:** if `fickess` already has a record in the domain's DNS settings, delete it. The first deploy creates the right one.
5. **Connect this repository:** Workers & Pages > Create application > GitHub, then choose this repository.
   - Name: `portfoliowebsite` (it must match `name` in `wrangler.jsonc`)
   - Production branch: `main`
   - Build command: `npm test && npm run build`
   - Deploy command: `npx wrangler deploy`
   - Builds for other branches: off
6. **Secrets:** in the new Worker's Settings > Variables and Secrets, add these with the type Secret:
   - `CONTACT_TO`: the inbox from step 3
   - `UPTIMEROBOT_API_KEY`: the key from UptimeRobot
   - `CLOUDFLARE_ANALYTICS_TOKEN`: a token made with [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22account_analytics%22%2C%22type%22%3A%22read%22%7D%5D&accountId=%2A&zoneId=all&name=PortfolioWebsite%20analytics)
   - `CLOUDFLARE_ACCOUNT_ID`: the long code after `dash.cloudflare.com/` in your browser's address bar

After that, every merge to `main` deploys the site. Until the secrets are set, the contact form shows an error, and the uptime cards and Cloudflare numbers say "Not wired up yet". Everything else works.

## Watch another site

- **Uptime:** the Observability page shows every monitor in the UptimeRobot account. Add one there and its card appears within a few minutes, without a deploy.
- **Cloudflare numbers:** add the Worker's name to `WORKERS` in `worker/metrics.js` and a block to `src/pages/observability/index.astro`. It must be in the same Cloudflare account, and needs no new token.

## Update the resume

Every deploy takes `Christopher_Fickess_Resume.pdf` from the latest [release of the resume repository](https://github.com/christopherfickess/resume/releases) and makes the page images that phones show. The resume repository's pipeline starts a deploy after each release it makes. After a release made by hand, use **Run workflow** on the [Deploy page](https://github.com/christopherfickess/PortfolioWebsite/actions/workflows/deploy.yml).

That repository is private, so the pipeline needs a token to read it. To set it up once:

1. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new). Under Repository access, choose **Only select repositories** and pick only `resume`. Under Permissions, add **Contents: Read-only**. It can read everything in that repository, but can't change it.
2. Save it as `RESUME_TOKEN` in [this repository's Actions secrets](https://github.com/christopherfickess/PortfolioWebsite/settings/secrets/actions).

If the token expires, the deploy stops with an error and the live site stays as it is. Make a new token and update the secret.

Until the token is set and a first release exists, and always with the manual setup, the site uses the PDF committed in `public/resume/`. To update that copy, replace the file, run `tools/render-resume-pages.sh`, and commit both the PDF and the images.
