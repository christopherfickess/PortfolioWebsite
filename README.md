# PortfolioWebsite

Chris Fickess's portfolio, served by Cloudflare at https://fickess.starlight-dogfood.me.

The pages are built with [Astro](https://astro.build) into plain HTML. A small Cloudflare Worker handles the things that need a server: the contact form, visitor accounts, and the uptime cards and Cloudflare numbers on the Observability page.

## Where things are

| Path | What it is |
| --- | --- |
| `src/pages/` | One file per page: Home, Projects, Resume, Observability, Contact, Account, Privacy, Security, Admin |
| `src/components/`, `src/layouts/` | The parts shared by every page, such as the menus and footer |
| `src/data/project-links.js` | Where the Projects page links go |
| `src/data/savable-projects.js` | The projects visitors can save to their account |
| `src/scripts/` | Code that runs in the visitor's browser. `account/` is for the accounts, `admin/` for the admin page |
| `src/styles/` | `rails.css` is the current design, on top of `legacy-styles.css` |
| `public/` | Files served as they are: images, fonts, the resume, and security headers in `_headers` |
| `worker/` | Server code: `contact.js` emails the form, `uptime.js` reads UptimeRobot, `metrics.js` reads Cloudflare's numbers for this site, the travel site, the photography site and the demo shop. `account/` runs the visitor accounts, and `admin/` the admin page, and `conversation/` the emails sent and received there |
| `migrations/` | The tables of the accounts' database |
| `wrangler.jsonc` | Cloudflare settings: address, email senders, rate limits, database |
| `.github/workflows/deploy.yml` | The pipeline that sets up Cloudflare and deploys |
| `tools/setup-cloudflare.mjs` | The setup step of that pipeline |

## Run it on your computer

Needs Node 22.23.4 or newer. Cloudflare uses the version in `.node-version`.

```bash
npm install
npm run dev       # pages only, reloads as you edit
npm run preview   # the full site with the contact form and live data
npm test          # tests for the server code
npm run accounts  # tests the accounts in a real browser (npm run build first)
npm run admin     # the same for the admin page (not at the same time as the accounts)
```

`npm run preview` doesn't send real email unless `RESEND_API_KEY` is set. To fill in the secrets there, put `CONTACT_TO=...` and `UPTIMEROBOT_API_KEY=...` in a file named `.dev.vars` (git ignores it).

## Set up Cloudflare (once)

Pick one of the two ways below. The pipeline is the easier one. Both need `starlight-dogfood.me` to be in your Cloudflare account.

### With the pipeline (recommended)

The pipeline in `.github/workflows/deploy.yml` does the setup and the deploys. It needs four things from you:

1. **Create a Cloudflare API token.** Open [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_routes%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22dns%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22zone%22%2C%22type%22%3A%22read%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%2C%7B%22key%22%3A%22d1%22%2C%22type%22%3A%22edit%22%7D%5D&accountId=%2A&zoneId=all&name=PortfolioWebsite%20deploy), which fills in the first six permissions, and add the last five yourself. Under Zone Resources, choose only `starlight-dogfood.me`.

   | Scope | Permission | Access | Why |
   | --- | --- | --- | --- |
   | Account | Workers Scripts | Edit | Deploy the site |
   | Account | Account Settings | Read | Deploy the site |
   | Zone | Workers Routes | Edit | Connect the address |
   | Zone | DNS | Edit | Add DNS records |
   | Zone | Zone | Read | Find the domain |
   | Account | D1 | Edit | Create and update the accounts' database |
   | Account | **Email Sending** | Edit | Turn on the contact form's sender |
   | Account | **Email Routing Addresses** | Edit | Register your inbox |
   | Account | **Turnstile** | Edit | Create the bot check for sign-up (optional) |
   | Zone | **Email Routing Rules** | Edit | Bring answers to your replies back to the admin page (optional) |
   | Zone | **Zone Settings** | Edit | The same, unless you turn on Email Routing by hand (optional) |

2. **Create a second token for the Cloudflare numbers.** Open [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22account_analytics%22%2C%22type%22%3A%22read%22%7D%5D&accountId=%2A&zoneId=all&name=PortfolioWebsite%20analytics), which fills in its only permission, Account Analytics: Read. It can't change anything, so the site never holds the token from step 1.
3. **Add these secrets** in [this repository's Actions secrets](https://github.com/christopherfickess/PortfolioWebsite/settings/secrets/actions):
   - `CLOUDFLARE_API_TOKEN`: the token from step 1
   - `CONTACT_TO`: the inbox for contact form messages
   - `UPTIMEROBOT_API_KEY`: the key from UptimeRobot
   - `CLOUDFLARE_ANALYTICS_TOKEN`: the token from step 2
   - `RESEND_API_KEY` (optional): sends the account emails. Add `mail.starlight-dogfood.me` under [Domains](https://resend.com/domains) in Resend, then make a key with sending access to it. The travel site, Fox & Fern and the portfolio share that domain, because the free plan allows three.
4. **Run it, then confirm your inbox.** Merging to `main` starts the pipeline, or use **Run workflow** on the [Deploy page](https://github.com/christopherfickess/PortfolioWebsite/actions/workflows/deploy.yml). Cloudflare emails you a link: click it once.

After that, every merge to `main` deploys the site. To change a secret, update it in GitHub and run the pipeline again.

The first deploy creates the DNS record for `fickess.starlight-dogfood.me`, and replaces one if it already exists. If `CONTACT_TO`, `UPTIMEROBOT_API_KEY` or `CLOUDFLARE_ANALYTICS_TOKEN` is missing, or an email step fails, the site still deploys and the run shows a warning that says what to fix.

### Manually

Everything is done in the Cloudflare dashboard, and Cloudflare deploys the site instead of GitHub.

1. **Turn the pipeline off**, so the site isn't deployed twice: on the [Deploy page](https://github.com/christopherfickess/PortfolioWebsite/actions/workflows/deploy.yml), open the **...** menu and choose **Disable workflow**. This also stops its tests on pull requests.
2. **Email sender:** Compute > Email Service > Email Sending > Onboard Domain, and choose `starlight-dogfood.me`. Cloudflare adds the DNS records.
3. **Your inbox:** Compute > Email Service > Email Routing > Destination Addresses. Add the inbox for contact messages and click the link in the email you get.
4. **Check DNS:** if `fickess` already has a record in the domain's DNS settings, delete it. The first deploy creates the right one.
5. **Database:** Storage & Databases > D1 > Create, named `portfoliowebsite`. The build's API token also needs Account > D1 > Edit.
6. **Connect this repository:** Workers & Pages > Create application > GitHub, then choose this repository.
   - Name: `portfoliowebsite` (it must match `name` in `wrangler.jsonc`)
   - Production branch: `main`
   - Build command: `npm test && npm run build`
   - Deploy command: `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy`
   - Builds for other branches: off
7. **Secrets:** in the new Worker's Settings > Variables and Secrets, add these with the type Secret:
   - `CONTACT_TO`: the inbox from step 3
   - `UPTIMEROBOT_API_KEY`: the key from UptimeRobot
   - `CLOUDFLARE_ANALYTICS_TOKEN`: a token made with [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22account_analytics%22%2C%22type%22%3A%22read%22%7D%5D&accountId=%2A&zoneId=all&name=PortfolioWebsite%20analytics)
   - `CLOUDFLARE_ACCOUNT_ID`: the long code after `dash.cloudflare.com/` in your browser's address bar
   - `RESEND_API_KEY`, `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` (optional): for the account emails and the bot check

After that, every merge to `main` deploys the site. Until the secrets are set, the contact form shows an error, and the uptime cards and Cloudflare numbers say "Not wired up yet". Everything else works.

## Visitor accounts

Demo accounts only. They work like the ones on the travel and photography sites and share most of
their code: `worker/account/`, `src/scripts/account/` and `src/styles/account.css`. A fix in one probably
belongs in the others too. `worker/account/site.js` and `worker/account/saved.js` hold what is different
here. Users are separate: an account on one site doesn't work on the others.

- **Signing in:** a username or confirmed email with a password, or a passkey. Passkeys are tied to the
  site's address. An authenticator app is optional, and backup codes work when all else fails.
- **What it holds:** saved projects with notes, and the contact messages sent while signed in.
- **Emails:** the PIN, reset links and sign-in warnings go through Resend. `DAILY_TOTAL` in
  `worker/account/site.js` leaves room for the other sites in the free 100 a day.
- **Bots:** sign-up needs Cloudflare Turnstile, which the pipeline creates. Without its permission the
  deploy warns, and sign-up works without the check.
- **Changing the tables:** add a new file to `migrations/`. Never edit one that has been deployed.
- **HEIC photos** are converted in the browser by `libheif-js` (LGPL-3.0), which the build copies
  to `public/vendor/` with its licence.

## Admin page

`/admin/` is for the people who run the site. It works like the travel site's admin page, but its admins are
separate: an admin there is nobody special here.

- **Who sees it.** Only admins. Everyone else gets the same "page not found" page as for any address that doesn't exist, and the
  account page shows an **Admin page** button to admins only.
- **Adding or removing an admin.** Create a normal account on the site first. Then open the
  [Admins workflow](https://github.com/christopherfickess/PortfolioWebsite/actions/workflows/admins.yml), choose **Run workflow**, and
  type the username. Only people who can change this repository can run it, and nothing on the site itself can
  make an admin. The log is public, so it never shows the username.
- **Two steps.** An admin with a password also has to turn on the authenticator app. An admin who only
  uses passkeys is fine as is.
- **Messages** from the contact form are kept for 12 months (`KEEP_FOR` in `worker/admin/messages.js`, and the
  privacy page). The email is still sent as before.
- **Replies from the admin page** go out through Resend and count toward its free 100 emails a day. The visitor's
  answer goes to `REPLY_ADDRESS` (`wrangler.jsonc`) with a key after a `+` that says which message it is about.
  Cloudflare's Email Routing hands it to `worker/conversation/`, which keeps it under the message and emails you
  that it came. Files aren't kept: the original email is forwarded to `CONTACT_TO`, and so is any answer that can't be saved.
  `worker/conversation/` is the same on the travel site and Fox & Fern, except for `site.js`.
  - **In their account:** visitors who were signed in when they sent the message also see the replies on their account page, under
    **Past messages**, and can answer there (20 answers a day at most). Those answers land in the same conversation. Reading and
    answering there works without Email Routing. Someone who removed the message from their account only gets the emails.
  - **Set up once:** `tools/setup-replies.mjs` does it after each deploy, with the two optional Zone permissions
    in the table above. It turns on Email Routing for the domain, which adds MX records to it. To add permissions to a token you have, open
    [API Tokens](https://dash.cloudflare.com/profile/api-tokens), choose **...** > **Edit**, save, and run the
    Deploy workflow again. Until then the button opens your own mail program.
  - **Without Zone Settings:** in the [dashboard](https://dash.cloudflare.com/?to=/:account/email-service/routing), choose
    **Onboard Domain** and the domain, then turn on **subaddressing** in its **Settings**. Once is enough for every site on the
    domain. Run the Deploy workflow again: it checks the domain's mail records and adds the rule. It can't check subaddressing.
    If the domain has another provider's MX records, Cloudflare stops with an error.
  - **All by hand:** in Compute > Email Service > Email Routing, turn it on for the domain, turn on subaddressing in its
    settings, and add a rule that sends `REPLY_ADDRESS` to this site's Worker. Then give the Worker a secret `REPLIES_ON` with the value `yes`.
- **Accounts** lists who signed up. It leaves out notes, phone numbers and home cities, and the privacy page says
  so. An admin can delete an account, or pause new ones for everybody.
- **Saved replies** are texts to start an answer from. `{name}` becomes the visitor's first name.
- **Activity** lists what admins changed, for 12 months. It stores ids and no visitor names.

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
