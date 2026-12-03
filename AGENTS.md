# tradeclerks-site — Agent Rules

Rules for any AI coding agent working in this repo. **The full rules are the app repo's
`AGENTS.md`** (the `trade-clerks` repo, usually checked out beside this one as
`trade-clerks-app`): read it first. Its hard rules, HIGH-RISK rules, model rules and
AUTOPILOT loop apply here as they do there. This file repeats what is particular to the site
(the website plan, `docs/plans/WEBSITE_PLAN.md` in the app repo, section 4.4). If the two
disagree, or the app repo isn't at hand, stop and ask Steve.

## Hard rules here

- **A merge to `main` is a publish.** It reaches tradeclerks.com within minutes. **Only Steve
  merges in this repo, HIGH-RISK or not.** Never push to `main`. An agent's work ends at a pull
  request and Steve's card.
- **Never hold a Cloudflare sign-in or token, and never run its deploy command**
  (`wrangler deploy`, `wrangler versions upload`, or anything else that changes what Cloudflare
  serves). The site is published only by Steve's merge. `wrangler dev`, which serves the files
  on this Mac and signs in to nothing, is fine for checking: use the version named in
  `wrangler.jsonc`'s first comment (the one Cloudflare's build uses), installed outside this
  repo, with `WRANGLER_SEND_METRICS=false` so it reports nothing.
- **This repo is public until Steve makes it private.** Anyone can read every branch and every
  pull request. Never commit, or write in a pull request, a key, a token, a link token, an
  account id, a checkout link (the sandbox one above all) or an email address other than the
  public `support@` and `privacy@` ones the pages already show. One exception, public by design
  (site PR S2, 2026-12-02): the Apple Team ID in `.well-known/apple-app-site-association`.
  Apple's servers hand that file to anyone and every signed build of the app carries the ID.
- **Never touch DNS, the domain, or Cloudflare's dashboard.** Those are Steve's steps, one at a
  time, on a card.

## The customer page is fenced off

`v/index.html` (the invoice or quote a customer opens from an email; every such email sent
since 2026-11-04 points at it), `connect/google.html` (the return address registered at
Google), `style.css` and `logo.png` are **never edited by a redesign or a hosting change**, and
the host is given **no `_redirects` file and a `_headers` file with one rule only**
(`tests/published-files.test.mjs` fails otherwise), so no header of ours is set on the first two
and the addresses in use (`/v/`, `/connect/google`) answer 200 with no redirect. The one rule
(site PR S2, 2026-11-18) gives the Password AutoFill and sign-in link file,
`/.well-known/apple-app-site-association`, its `application/json` type: it has no extension, and
Cloudflare serves such a file with no type at all. Any other rule in `_headers` is its own
HIGH-RISK pull request. (Until S2 the rule was "no `_headers` file".) Only their other spellings
(`/v`, `/v/index.html`, `/connect/google.html`) are sent on to those addresses by the host. A change to any of them is its
own HIGH-RISK pull request, tested with a real invoice link, a real quote link and a real
Google connect.

## HIGH-RISK in this repo

The app repo's list applies. Here that means: anything that changes who serves the site or an
address already in use (`wrangler.jsonc`, `make-dist.mjs`); `/v/`,
`/connect/google`, `/stripe/`; the legal text (`content/`, `terms.html`, `privacy.html`);
sign-in, sign-up and payment pages (`/signin` since S2); the Password AutoFill and sign-in link
file (`.well-known/apple-app-site-association`) and `_headers`; any security header. Such a pull request says
"HIGH-RISK: <area>" and **"NEEDS FABLE REVIEW BEFORE MERGE"** at the top of its description and
gets a `cold-reviewer` run on Fable (the agent lives in the app repo's `.claude/agents/`), its
findings numbered in the description with what was done about each.

## What is published

- `make-dist.mjs` names every published file (`PUBLISHED`) and every working file that is never
  served (`NOT_PUBLISHED`). Cloudflare's build runs the test and then `node make-dist.mjs`, and
  serves `dist/` as plain files (`wrangler.jsonc`, whose first comment gives the two commands
  set in Cloudflare's dashboard). **A new file goes in one list or the other in the same pull
  request.** If it's in neither, the test fails and so does Cloudflare's build, and the last
  good site stays up.
- **Cloudflare is the only host** (since the move's last step, website plan section 5, step 11,
  December 2026). GitHub Pages is switched off for this repo (its publishing source set to
  "None", so no merge republishes there: `gh api repos/<owner>/<repo>/pages` answers 404), and
  `CNAME` and `_config.yml`, which only GitHub read, are gone; the test fails if either comes
  back. `tradeclerks.com` is attached to the site
  in Cloudflare's dashboard and `www` is sent to it by a redirect rule there (Steve's, like every
  dashboard setting); neither is written in `wrangler.jsonc`, and the test refuses a `routes` key.
  The site's default Cloudflare address is off (`workers_dev: false` in `wrangler.jsonc`; every
  deploy sets it to what that line says).
- **If a merge breaks the site,** the way back is Cloudflare's own: Steve rolls the site back to
  the version before it (Workers & Pages → the site → Deployments), then the fix, or a revert, is
  an ordinary pull request. A rollback puts back the files and how their addresses answer, and
  nothing else: no dashboard setting, no DNS record, and not this repo, whose `main` still holds
  the bad commit. So until the fix or the revert is merged, nothing else is merged here (any
  merge, or a retried build, would publish the bad commit again). There is no second host to
  fall back to.
- An address is a file: `/terms` is `terms.html`, `/v/` is `v/index.html`, and a page that must
  answer with no redirect and no trailing slash is `<name>.html`, never `<name>/index.html`.

## Before a pull request

- `node --test tests/published-files.test.mjs tests/quote-total.test.mjs` passes.
- The legal pages are rebuilt only as `README.md` says, from the app repo's `main`.
- The description says what a visitor will see change (often: nothing), the HIGH-RISK line or
  "Not HIGH-RISK", the review's findings, and what was checked and where.

## After every merge: the site check

An agent checks the public site (website plan 5.1). **Every page is fetched twice, with the
check's honest `User-Agent` both times: once plainly, and once the way a browser asks, with a
browser's own `Accept` line (`Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8`).
Both answers must be byte for byte the reviewed file.** Why: on 2026-12-02 Cloudflare's Web
Analytics script was found on every page, the customer's invoice page included, after every
earlier check, all of them plain fetches, had passed. That day the script was added only when the
request sent `Accept: text/html`. Its docs, as read in December 2026, don't say what triggers it, and another of its
features may key on something else, so the second fetch narrows the gap and doesn't close it:
see the browser look below.

- `/`, `/terms`, `/privacy` answer 200 with the right words, and `/terms.html` reaches `/terms`;
- `/v/` answers 200 and is byte for byte the reviewed file;
- `/connect/google?state=x`, `/stripe/return` and `/stripe/refresh` answer 200 with no redirect;
- `/signin` and `/support` answer 200 with no redirect (since S2);
- `/.well-known/apple-app-site-association` answers 200 with no redirect, as `application/json`,
  byte for byte the reviewed file, and `/_headers` answers 404 (since S2);
- `/style.css` and `/logo.png` answer 200, unchanged, with the same content type as before;
- no page, fetched either way, has a script or a rewritten email address it didn't have before:
  nothing from `cloudflareinsights`, no `email-protection` link, no `/cdn-cgi/` address, and no
  `<script` the repo's file doesn't have;
- `https://www.tradeclerks.com/<path>?<query>` and `http://tradeclerks.com/<path>?<query>` both
  answer 301 to the same path and query on `https://tradeclerks.com` (a rule and a setting in
  Cloudflare's dashboard, so no test here can hold them);
- the working files (`README.md`, `AGENTS.md`, `CLAUDE.md`, `build.py`, `make-dist.mjs`,
  `wrangler.jsonc`, `content/`, `tests/`) and a made-up address answer 404.

The same check is run again after Steve changes a setting in Cloudflare's dashboard that can
touch what a page holds or how it is served (anything under Speed, Security, Rules, Analytics,
the site's own Domains & Routes, or the DNS records for `tradeclerks.com` and `www`): those
settings are in no file, so only the live site shows them. After such a change the agent also
opens `/v/` and one other page in a real browser (the browser pane) and reads the console and
the list of what the page loaded: nothing may come from a host the page's own file doesn't
name, and nothing from an address under `/cdn-cgi/` on our own host (that is where Cloudflare's
added helpers load from and report to). What the check finds that isn't in the repo's files is told to Steve the same day; the fix
is his, in the dashboard.

The site's default Cloudflare address (`….workers.dev`) is off since the move's last step. That
it stays off is checked after any merge that changes `wrangler.jsonc` and after any change to
the site's Domains & Routes, not after every merge: pass is that the address no longer answers
200 with the home page's bytes, and the status it does answer is written down. Send the check's
honest, descriptive `User-Agent` there: Cloudflare refuses some tools' default ones on such
addresses (error 1010) whether the site is on or off, so a refusal of that kind proves nothing.
**That address holds the Cloudflare account's own name: never write it in a pull request, a
commit or a file here.** It is in no file, so Steve gives it in the chat when it's needed. What
needs an emailed link (a real invoice or quote) or a sign-in is Steve's to check.
