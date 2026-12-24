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
| `.github/workflows/deploy.yml` | The pipeline that sets up Cloudflare and deploys |
| `tools/setup-cloudflare.mjs` | The setup step of that pipeline |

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

The pipeline in `.github/workflows/deploy.yml` does the setup and the deploys. It needs `starlight-dogfood.me` to be in your Cloudflare account, and three things from you:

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

2. **Add three secrets** in [this repository's Actions secrets](https://github.com/christopherfickess/PortfolioWebsite/settings/secrets/actions):
   - `CLOUDFLARE_API_TOKEN`: the token from step 1
   - `CONTACT_TO`: the inbox for contact form messages
   - `UPTIMEROBOT_API_KEY`: the key from UptimeRobot
3. **Run it, then confirm your inbox.** Merging to `main` starts the pipeline, or use **Run workflow** on the [Deploy page](https://github.com/christopherfickess/PortfolioWebsite/actions/workflows/deploy.yml). Cloudflare emails you a link: click it once.

After that, every merge to `main` deploys the site. To change a secret, update it in GitHub and run the pipeline again.

The first deploy creates the DNS record for `fickess.starlight-dogfood.me`, and replaces one if it already exists. If a secret is missing or an email step fails, the site still deploys and the run shows a warning that says what to fix.

## Update the resume

Replace `public/resume/Christopher_Fickess_Resume.pdf`, then run `tools/render-resume-pages.sh` to refresh the page images that phones show.
