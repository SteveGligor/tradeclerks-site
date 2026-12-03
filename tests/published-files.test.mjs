// What Cloudflare serves is exactly the files make-dist.mjs names, unchanged, and nothing
// else in the repo. Run: node --test tests/published-files.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeDist, NOT_PUBLISHED, PUBLISHED } from '../make-dist.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Made on a machine, never committed (.gitignore), so never part of the repo's files.
const LOCAL_ONLY = ['.git', 'dist', '.wrangler', 'node_modules'];

function filesUnder(dir, skip = []) {
  const found = [];
  const walk = (rel) => {
    for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const path = rel ? `${rel}/${entry.name}` : entry.name;
      if (!rel && skip.includes(entry.name)) continue;
      if (entry.isDirectory()) walk(path);
      else found.push(path);
    }
  };
  walk('');
  return found.sort();
}

// The repo's files as git sees them: committed, or new and not ignored. A file the Mac
// leaves behind and .gitignore names (.DS_Store) is not one of them. Without git (a copy
// of the folder with no .git), every file in the folder is looked at instead.
function repoFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const files = out.split('\0').filter(Boolean).sort();
    if (files.length > 0) return files;
  } catch {
    // fall through to the folder itself
  }
  return filesUnder(ROOT, LOCAL_ONLY);
}

const notPublished = (file) =>
  NOT_PUBLISHED.some((name) => (name.endsWith('/') ? file.startsWith(name) : file === name));

test('dist holds the published files and nothing else, byte for byte', () => {
  const out = mkdtempSync(join(tmpdir(), 'tradeclerks-dist-'));
  try {
    makeDist(out);
    assert.deepEqual(filesUnder(out), [...PUBLISHED].sort());
    for (const file of PUBLISHED) {
      assert.ok(readFileSync(join(out, file)).equals(readFileSync(join(ROOT, file))), `${file} was changed on the way to dist`);
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('every file in the repo is named as published or as not published, never both', () => {
  const files = repoFiles();
  assert.ok(files.includes('make-dist.mjs'), 'the list of the repo\'s files is wrong');
  for (const file of files) {
    const isPublished = PUBLISHED.includes(file);
    assert.ok(isPublished || notPublished(file), `${file} is in neither list in make-dist.mjs: say whether the site serves it`);
    assert.ok(!(isPublished && notPublished(file)), `${file} is in both lists in make-dist.mjs`);
  }
  assert.equal(new Set(PUBLISHED).size, PUBLISHED.length, 'a file is listed twice in PUBLISHED');
});

test('the addresses already in use are still published', () => {
  // Website plan 1.2: every invoice and quote email, the app, Google and Stripe point here.
  for (const file of ['index.html', 'terms.html', 'privacy.html', 'style.css', 'logo.png', 'v/index.html', 'connect/google.html', 'stripe/return.html', 'stripe/refresh.html']) {
    assert.ok(PUBLISHED.includes(file), `${file} must stay published`);
  }
  // Named google.html and return.html, not folders, so they answer with no redirect.
  assert.ok(!PUBLISHED.some((f) => /^(connect\/google|stripe\/(return|refresh))\/index\.html$/.test(f)));
});

test("GitHub Pages' leftovers are gone, and nothing brings them back", () => {
  // The move's last step (website plan section 5, step 11): GitHub Pages is off and Cloudflare
  // is the only host. CNAME told GitHub which domain to answer for, and _config.yml told its
  // builder which working files to leave out. With neither host reading them, a copy that came
  // back would only suggest GitHub still serves something, and a CNAME file is what GitHub Pages
  // reads to claim the domain if Pages were ever switched on again.
  const files = repoFiles();
  for (const name of ['CNAME', '_config.yml']) {
    assert.ok(!files.includes(name), `${name} is back in the repo: GitHub Pages is off (website plan, step 11)`);
    assert.ok(!PUBLISHED.includes(name) && !NOT_PUBLISHED.includes(name), `${name} is still named in make-dist.mjs`);
  }
});

test('no published name starts with "." or "_", except the two that are meant to', () => {
  // Cloudflare's tool reads some such names in the served folder as settings, not as files:
  // .assetsignore silently leaves matching files out of the upload, _worker.js fails the
  // deploy, _redirects and _headers change how addresses answer. The two below are published on
  // purpose (site PR S2): Cloudflare serves the first and reads the second, whose one rule has
  // its own test. (Until the move's last step this line also kept GitHub's builder, which skips
  // such names, in step.)
  const ON_PURPOSE = ['.well-known/apple-app-site-association', '_headers'];
  for (const file of PUBLISHED) {
    if (ON_PURPOSE.includes(file)) continue;
    assert.ok(!file.split('/').some((part) => /^[._]/.test(part)), `${file}: a name starting with "." or "_" is published only after its own review`);
  }
});

test("Cloudflare's settings: plain files from dist, same addresses, a real 404, no code of ours", () => {
  const text = readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8');
  const settings = JSON.parse(text.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n'));
  assert.deepEqual(settings, {
    name: 'tradeclerks-site',
    compatibility_date: settings.compatibility_date,
    // Off since the move's last step: the default Cloudflare address was a second public copy.
    workers_dev: false,
    preview_urls: false,
    assets: { directory: './dist', html_handling: 'auto-trailing-slash', not_found_handling: 'none' },
  });
  assert.match(settings.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
  // The exact match above already refuses a "routes" or "route" key. Said out loud because of
  // what one does: with it, Cloudflare's tool takes over that address's DNS record on every
  // deploy without asking. tradeclerks.com is attached in the dashboard (wrangler.jsonc).
  assert.ok(!('routes' in settings) && !('route' in settings), 'no address is written into wrangler.jsonc without its own HIGH-RISK review');
  // One settings file only. Cloudflare's tool reads wrangler.json before wrangler.jsonc, and
  // wrangler.toml when neither is there, so a second file would quietly take this one's place.
  const files = repoFiles();
  for (const name of ['wrangler.json', 'wrangler.toml']) {
    assert.ok(!files.includes(name), `${name} would be read by Cloudflare's tool in place of, or beside, wrangler.jsonc`);
  }
});

test('make-dist deletes nothing outside dist/: a folder with something in it is refused, untouched', () => {
  // Only ever a temporary folder made here: a folder that matters is never handed to makeDist.
  const out = mkdtempSync(join(tmpdir(), 'tradeclerks-dist-'));
  try {
    writeFileSync(join(out, 'keep.txt'), 'keep');
    assert.throws(() => makeDist(out), /only dist\/ is ever emptied/);
    assert.deepEqual(filesUnder(out), ['keep.txt']);
    assert.equal(readFileSync(join(out, 'keep.txt'), 'utf8'), 'keep');
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('no file of redirects is published, and _headers holds one rule, for the site file only', () => {
  // The customer page and the Google return page get no header from the host (website plan
  // 4.2, 6.3), and no address is redirected by a file. Either is its own reviewed change.
  assert.ok(!PUBLISHED.includes('_redirects'), '_redirects must not be published without its own review');
  // Site PR S2: the one exception. Apple's file has no extension, and Cloudflare serves a file
  // with no extension with no content type at all (checked with wrangler dev, 2026-11-18).
  // Every line that isn't blank or a comment, exactly: one address, one header, nothing else.
  const rules = readFileSync(join(ROOT, '_headers'), 'utf8').split('\n').filter((line) => line.trim() && !line.trim().startsWith('#'));
  assert.deepEqual(rules, ['/.well-known/apple-app-site-association', '  Content-Type: application/json']);
});

// ── Site PR S2: the sign-in link's file, /signin and /support ──

// The sign-in link's address, and only when it carries a token (the email's link is
// /signin#token_hash=<hash>). A bare /signin is never claimed: /signin's own script leaves that
// in the address bar, and the app answers a link with no token with "expired or already used",
// which would be false while the email's code still works (cold review, finding 1).
const SIGNIN_COMPONENTS = [
  { '/': '/signin', '#': 'token_hash=*' },
  { '/': '/signin/', '#': 'token_hash=*' },
];

test('the Password AutoFill and sign-in link file: /signin only, saved passwords, a real Team ID', () => {
  // The JSON the app expects (trade-clerks #480; app.json: applinks: and webcredentials:
  // tradeclerks.com, bundle id com.tradeclerks.app). A placeholder or a mistyped Team ID fails
  // here, so Cloudflare's build fails and the last good site stays up.
  const text = readFileSync(join(ROOT, '.well-known/apple-app-site-association'), 'utf8');
  const file = JSON.parse(text);
  assert.ok(Buffer.byteLength(text) < 128 * 1024, "Apple reads no more than 128 KB");
  assert.deepEqual(Object.keys(file).sort(), ['applinks', 'webcredentials']);
  assert.deepEqual(Object.keys(file.applinks), ['details']);
  assert.equal(file.applinks.details.length, 1);
  const [entry] = file.applinks.details;
  assert.deepEqual(Object.keys(entry).sort(), ['appIDs', 'components']);
  assert.equal(entry.appIDs.length, 1);
  const [appID] = entry.appIDs;
  assert.match(appID, /^[A-Z0-9]{10}\.com\.tradeclerks\.app$/, `${appID} is not <Team ID>.com.tradeclerks.app (the Team ID is 10 capital letters and digits, from Apple Developer → Membership details)`);
  // Nothing under /v/, /connect/, /stripe/, /start, /thanks, /subscribe, /billing, /support,
  // /terms or /privacy opens the app: only the sign-in link's address.
  assert.deepEqual(entry.components, SIGNIN_COMPONENTS);
  assert.deepEqual(file.webcredentials, { apps: [appID] });
});

const NEW_PAGES = ['signin.html', 'support.html'];
const page = (file) => readFileSync(join(ROOT, file), 'utf8');
const sha256 = (text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

// Every <script> or <style> block in a page, however its tag is written. Each must be the bare
// tag (<script>, <style>): one with an attribute (a type, a src, a nonce) fails here, so no
// block can sit in the page that the checks below don't read (cold review, finding 3).
function inline(html, tag, file = 'the page') {
  const blocks = [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}\\s*>`, 'gi'))];
  const openings = html.match(new RegExp(`<${tag}\\b`, 'gi')) ?? [];
  assert.equal(blocks.length, openings.length, `${file}: a <${tag}> is never closed`);
  for (const [whole, attrs] of blocks) {
    assert.ok(attrs === '' && whole.startsWith(`<${tag}>`), `${file}: every <${tag}> must be the bare tag, written in small letters`);
  }
  return blocks.map((m) => m[2]);
}

// Each new page opens with these lines and nothing else, so its policy tag is the first thing
// in <head> after the encoding: a browser ignores a policy tag outside <head>, and one inside a
// comment is no tag at all (re-review, finding N2).
const HEAD_START = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="';

// The page as a browser reads it, without its comment. Each new page has exactly one comment,
// plainly opened and closed. The checks that something must be on the page (the policy, the
// referrer and robots tags, the script's place) read this; the checks that something must
// not be read the page as written, comment included.
function uncommented(html, file) {
  assert.equal((html.match(/<!--/g) ?? []).length, 1, `${file} must have exactly one comment`);
  assert.equal((html.match(/--!?>/g) ?? []).length, 1, `${file}: its one comment must close once`);
  const without = html.replace(/<!--[\s\S]*?-->/, '');
  assert.ok(without.length < html.length && !/<!--|--!?>/.test(without), `${file}: its comment isn't plainly opened and closed`);
  return without;
}

// The page's one policy tag, exactly as written here, and its directives by name.
function policyOf(html, file) {
  assert.ok(html.startsWith(HEAD_START), `${file}: the policy tag must be the first thing in <head> after the encoding`);
  const tags = html.match(/<meta\b[^>]*content-security-policy[^>]*>/gi) ?? [];
  assert.equal(tags.length, 1, `${file} must have exactly one Content-Security-Policy tag`);
  const policy = /^<meta http-equiv="Content-Security-Policy" content="([^"]*)">$/.exec(tags[0])?.[1];
  assert.ok(policy, `${file}: the Content-Security-Policy tag isn't written the expected way`);
  const directives = {};
  for (const part of policy.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    assert.ok(name && !(name in directives), `${file}: the policy names ${name || 'nothing'} twice or not at all`);
    directives[name] = values;
  }
  return { policy, directives, at: html.indexOf(tags[0]) };
}

// Every address a tag can load or send to, in either kind of quotes or none.
const ADDRESS_ATTR = /\b(src|href|action|formaction|poster|data|ping|manifest|background|cite|longdesc)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*))/gi;

test('the new pages load nothing from another site and send no referrer', () => {
  for (const file of NEW_PAGES) {
    const html = page(file);
    assert.ok(PUBLISHED.includes(file), `${file} must be published`);
    // Website plan 4.2: no outside scripts, fonts or images, so no Google font either.
    for (const [, attr, a, b, c] of html.matchAll(ADDRESS_ATTR)) {
      const value = (a ?? b ?? c ?? '').trim();
      assert.ok((value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) || value.startsWith('mailto:'), `${file}: ${attr}="${value}" isn't on this site`);
    }
    // Nothing that loads or goes somewhere by another route: a list of images, a timed
    // redirect, a base address, a frame, a plug-in, a form, a style or a script written on a tag.
    assert.ok(!/\bsrcset\b/i.test(html), `${file}: no srcset`);
    assert.ok(!/http-equiv\s*=\s*["']?\s*refresh/i.test(html), `${file}: no timed redirect`);
    assert.ok(!/<(base|iframe|frame|object|embed|form|input|button|textarea|select|svg|math|video|audio|source|track|portal)\b/i.test(html), `${file}: a tag that loads, frames or asks for something`);
    assert.ok(!/[\s\/"'](style|on[a-z]+)\s*=/i.test(html.replace(/<(script|style)>[\s\S]*?<\/\1>/g, '')), `${file}: a style or a script written on a tag`);
    assert.ok(!/@import|url\(/i.test(inline(html, 'style', file).join('')), `${file}: its style loads something`);
    // Really on the page (not in its comment), and in <head>.
    const read = uncommented(html, file);
    const referrer = read.indexOf('<meta name="referrer" content="no-referrer">');
    assert.ok(referrer !== -1 && referrer < read.indexOf('</head>'), `${file}: no referrer rule in <head>`);
  }
});

test('the new pages carry their own security rules, and every inline block is named by its hash', () => {
  // The site-wide security header is S3's; until then each new page says the same in a meta
  // tag: nothing from another site, no form, and only the exact inline blocks written here.
  for (const file of NEW_PAGES) {
    const html = page(file);
    const { policy, directives, at } = policyOf(html, file);
    // A policy in a tag only governs what comes after it.
    for (const later of ['<script', '<style', '<link', '<img', '<body']) {
      const first = html.toLowerCase().indexOf(later);
      assert.ok(first === -1 || at < first, `${file}: the policy must come before the first ${later}`);
    }
    assert.ok(!/https?:|\*|'unsafe-|data:|blob:|'strict-dynamic'|'nonce-/i.test(policy), `${file}: the policy allows more than this site: ${policy}`);
    const styles = inline(html, 'style', file);
    const scripts = inline(html, 'script', file);
    // The directives, by name and value, and no others (no script-src-elem, img-src-elem …).
    const expected = {
      'default-src': ["'none'"],
      'img-src': ["'self'"],
      'style-src': ["'self'", ...styles.map(sha256)],
      ...(scripts.length ? { 'script-src': scripts.map(sha256) } : {}),
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
    };
    assert.deepEqual(directives, expected, `${file}: the policy isn't exactly the expected one`);
  }
});

test('/signin never reads, checks or sends the token: its one script only clears the address bar', () => {
  // Website plan 2.7; trade-clerks #480's notes for S2. An email scanner that opens the link
  // can't use it up. The script takes the #token_hash=… out of the address bar and the tab's
  // own entry (a copied, shared, synced or reopened tab); the browser's history list may still
  // hold the first address for the token's hour (cold review, finding 2).
  const html = page('signin.html');
  const script = "if (location.hash) history.replaceState(null, '', location.pathname + location.search);";
  assert.deepEqual(inline(html, 'script', 'signin.html'), [script]);
  // The script runs before anything else on the page is asked for: in <head>, ahead of the
  // icon, the stylesheet and the style block, so nothing loads while the address has the token.
  const read = uncommented(html, 'signin.html');
  const at = read.indexOf(`<script>${script}</script>`);
  assert.ok(at !== -1, 'the script is not on the page as written');
  for (const later of ['<link', '<style', '</head>', '<body']) {
    assert.ok(at < read.indexOf(later), `/signin's script must come before the first ${later}`);
  }
  const robots = read.indexOf('<meta name="robots" content="noindex, nofollow">');
  assert.ok(robots !== -1 && robots < read.indexOf('</head>'), '/signin must say noindex in <head>');
});

test('/support has no script and only the reply time the pledge gives', () => {
  const html = page('support.html');
  assert.deepEqual(inline(html, 'script', 'support.html'), []);
  assert.match(html, /A real person replies within two business days\./);
  assert.match(html, /mailto:support@tradeclerks\.com/);
});

test('every address the new pages link to is a published page or file', () => {
  const served = new Set(['/', ...PUBLISHED.map((f) => '/' + f.replace(/index\.html$/, '').replace(/\.html$/, ''))]);
  for (const file of NEW_PAGES) {
    for (const [, value] of page(file).matchAll(/\bhref\s*=\s*["']?(\/[^"'#?\s>]*)/gi)) {
      assert.ok(served.has(value), `${file} links to ${value}, which isn't published`);
    }
  }
});

test('no published page says "30 seconds" (website plan 3, finding 7: nothing measures it)', () => {
  for (const file of PUBLISHED.filter((f) => f.endsWith('.html'))) {
    assert.ok(!/30 seconds/i.test(page(file)), `${file} still says "30 seconds"`);
  }
});
