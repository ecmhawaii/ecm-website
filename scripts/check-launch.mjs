// Launch gate. `npm run check:launch` builds the site, then FAILS while any draft-only
// item remains. Run it before asking for the launch merge.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SITE, SITE_NOINDEX, LEGAL_EFFECTIVE_DATE } from '../site.config.mjs';

const DIST = 'dist';
if (!existsSync(DIST)) { console.error('check:launch: dist/ not found. Run npm run build first.'); process.exit(2); }

const htmlFiles = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? htmlFiles(p) : p.endsWith('.html') ? [p] : [];
});
const pages = htmlFiles(DIST).map((file) => ({
  file,
  path: '/' + file.slice(DIST.length + 1).replace(/\.html$/, '').replace(/^index$/, ''),
  html: readFileSync(file, 'utf8'),
}));

const blockers = [];
const warnings = [];
const notes = [];

// 1. Placeholder images (sample stock photos or the unconfirmed hero) on any page.
const ph = pages.filter((p) => p.html.includes('data-placeholder="true"'));
if (ph.length) blockers.push(`Placeholder images on ${ph.length} pages: ${ph.map((p) => p.path).join(', ')} (replace slots in src/content/images.ts)`);
const imagesTs = readFileSync('src/content/images.ts', 'utf8');
const phSlots = [
  ...[...imagesTs.matchAll(/^\s*(?:export const )?(\w+)\s*[:=]\s*\{[^\n]*placeholder: true/gm)].map((m) => m[1]),
  ...[...imagesTs.matchAll(/^\s*(\w+):\s*stock\(/gm)].map((m) => m[1]),
];
if (phSlots.length) blockers.push(`Image slots still marked placeholder: ${phSlots.join(', ')}`);

// 2. noindex.
if (SITE_NOINDEX) blockers.push('SITE_NOINDEX is true in site.config.mjs (noindex on every page)');
// Pages that are noindex on purpose and kept out of the sitemap (astro.config.mjs): the 404 page,
// the thank you page after a form, and the printable checklists (2026-12-13). Any other noindex
// page blocks, and so does one of these if it ever lands in the sitemap.
const isIntentionalNoindex = (path) => path === '/404' || path === '/thank-you' || path.startsWith('/checklists/');
const hasNoindex = (p) => /<meta name="robots" content="[^"]*noindex/.test(p.html);
const noindexPages = pages.filter((p) => hasNoindex(p) && !p.html.includes('class="draft-badge"') && !isIntentionalNoindex(p.path));
if (noindexPages.length && !SITE_NOINDEX) blockers.push(`noindex tag on non-draft pages: ${noindexPages.map((p) => p.path).join(', ')}`);
if (existsSync(join(DIST, 'sitemap-0.xml'))) {
  const mapped = readFileSync(join(DIST, 'sitemap-0.xml'), 'utf8');
  const listedNoindex = pages.filter((p) => hasNoindex(p) && isIntentionalNoindex(p.path) && mapped.includes(`<loc>${SITE}${p.path}</loc>`));
  if (listedNoindex.length) blockers.push(`noindex pages listed in the sitemap: ${listedNoindex.map((p) => p.path).join(', ')}`);
}

// 3. Blocked robots.txt.
const robots = readFileSync('public/robots.txt', 'utf8');
if (/^\s*Disallow:\s*\/\s*$/m.test(robots)) blockers.push('public/robots.txt blocks all crawlers (swap in public/robots.launch.txt)');

// 4. A DRAFT page in the sitemap.
const sitemapFile = join(DIST, 'sitemap-0.xml');
if (existsSync(sitemapFile)) {
  const locs = [...readFileSync(sitemapFile, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname.replace(/\/$/, '') || '/');
  const drafts = pages.filter((p) => p.html.includes('class="draft-badge"'));
  const draftInMap = drafts.filter((d) => locs.includes(d.path || '/'));
  if (draftInMap.length) blockers.push(`DRAFT pages in the sitemap: ${draftInMap.map((d) => d.path).join(', ')}`);
  if (drafts.length) notes.push(`DRAFT pages (kept out of the sitemap, noindex): ${drafts.map((d) => d.path).join(', ')}`);
  const wrongHost = locs.length && !readFileSync(sitemapFile, 'utf8').includes(`<loc>${SITE}`);
  if (wrongHost) blockers.push(`Sitemap URLs do not start with SITE (${SITE})`);
} else {
  blockers.push('dist/sitemap-0.xml missing');
}

// 5. Unsplash in the CSP.
const headers = readFileSync('public/_headers', 'utf8');
if (headers.includes('images.unsplash.com')) blockers.push('images.unsplash.com is still allowed in the CSP (public/_headers img-src)');

// Extra safety checks.
const dashPages = pages.filter((p) => /[\u2013\u2014]/.test(p.html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')));
if (dashPages.length) blockers.push(`Em or en dashes in: ${dashPages.map((p) => p.path).join(', ')}`);
const launchRobots = readFileSync('public/robots.launch.txt', 'utf8');
if (!launchRobots.includes(`Sitemap: ${SITE}/sitemap-index.xml`)) blockers.push(`public/robots.launch.txt sitemap line does not match SITE (${SITE})`);
const ext = pages.filter((p) => /images\.unsplash\.com/.test(p.html));
if (ext.length) notes.push(`Pages hotlinking images.unsplash.com: ${ext.length}`);

const siteTs = readFileSync('src/content/site.ts', 'utf8');

// 6. Public phone (2026-11-25): the ECM Twilio number must be set in site.ts (const PHONE),
// and no built page may still show the placeholder.
const phoneLine = siteTs.match(/^const PHONE(?::\s*string)?\s*=\s*(.+?);\s*$/m);
const placeholder = (siteTs.match(/^export const PHONE_PLACEHOLDER\s*=\s*'([^']*)'/m) || [])[1];
const phoneRaw = phoneLine ? phoneLine[1].trim() : '';
const phoneValue = phoneRaw === 'PHONE_PLACEHOLDER' ? placeholder : phoneRaw.replace(/^['"`]|['"`]$/g, '');
const phoneDigits = phoneValue.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
const placeholderPages = pages.filter((p) => p.html.includes('data-phone-placeholder'));
// ECM's Google Business listing number (checked 2026-11-26) stands in until the Twilio sales line.
const GOOGLE_LISTING_DIGITS = '8089875782';
if (!phoneLine || !phoneValue || phoneValue === placeholder || phoneDigits.length !== 10 || placeholderPages.length) {
  blockers.push('Set the ECM Twilio number before launch.' + (placeholderPages.length ? ` (phone placeholder on ${placeholderPages.length} pages; PHONE in src/content/site.ts)` : ' (PHONE in src/content/site.ts)'));
} else if (phoneDigits === GOOGLE_LISTING_DIGITS) {
  blockers.push("PHONE is ECM's Google listing number. Switch to the Twilio sales line before launch: it rings the four agents (Ellard, Bleys, Diego, Jesse) at once (twilio/README.md).");
} else {
  // Sales line set. No built page may still carry the old listing number.
  const oldNumber = /987[\s.-]?5782/;
  const oldPages = pages.filter((p) => oldNumber.test(p.html));
  if (oldPages.length) blockers.push(`Old phone number 987-5782 still in the build on ${oldPages.length} pages: ${oldPages.map((p) => p.path).join(', ')}`);
}
// Personal numbers that must never be on the site.
// They come from the private setting BLOCKED_PHONE_NUMBERS (ten digits each, separated by commas) in
// the environment that runs this check. Never put them in this repo in any form. This
// script never prints them.
const blockedEntries = (process.env.BLOCKED_PHONE_NUMBERS || '').split(',').map((s) => s.trim()).filter(Boolean);
const blockedNumbers = blockedEntries.map((s) => s.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''));
if (!blockedEntries.length) {
  notes.push('NOT CHECKED: BLOCKED_PHONE_NUMBERS is not set, so the pages were not checked for personal phone numbers.');
} else if (blockedNumbers.some((n) => n.length !== 10)) {
  blockers.push('BLOCKED_PHONE_NUMBERS has an entry that is not a ten digit phone number. Separate numbers with commas.');
}
const phoneLike = /(?:tel:\+?1?|\+1[\s.-]?|\b1[\s.-])?\(?\b(\d{3})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})\b/g;
const blockedPages = pages.filter((p) => [...p.html.matchAll(phoneLike)].some((m) => blockedNumbers.includes(m[1] + m[2] + m[3])));
if (blockedPages.length) blockers.push(`A blocked phone number (a personal cell) is in the build on ${blockedPages.length} pages: ${blockedPages.map((p) => p.path).join(', ')}. Check PHONE in src/content/site.ts.`);
// Manual, not checked by this script: the call routing (docs/launch-runbook.md step 1.8).
notes.push('MANUAL before launch: test call to the sales line number rings Ellard, Bleys, Diego and Jesse, and the voicemail transcript arrives (docs/launch-runbook.md step 1.8).');

// 7. Draft gating (src/lib/draft.ts). Every confirm:false item is listed. Privacy and terms
// pages that are not confirmed are blockers (the forms and the SMS program link to them);
// the rest are warnings. A production build must contain no Draft badge.
const LAUNCH_BLOCKING = ['privacy-page', 'terms-page'];
const srcFiles = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? srcFiles(p) : /\.(ts|mjs|astro)$/.test(p) ? [p] : [];
});
const unconfirmed = [];
for (const file of srcFiles('src')) {
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return; // comments and docs
    const m = line.match(/\bconfirm:\s*false\b/);
    if (!m) return;
    const id = (line.match(/\bid:\s*'([^']+)'/) || [])[1] || '(no id on this line)';
    unconfirmed.push({ id, where: `${file}:${i + 1}`, revised: /\bwas:\s*'/.test(line) });
  });
}
for (const u of unconfirmed) {
  if (LAUNCH_BLOCKING.includes(u.id)) blockers.push(`Not confirmed: ${u.id} (${u.where}). Privacy and terms must be confirmed before launch.`);
  else if (u.revised) warnings.push(`Not confirmed (production keeps the old wording): ${u.id} (${u.where})`);
  else warnings.push(`Not confirmed (left out of production): ${u.id} (${u.where})`);
}
// 8. Privacy and terms effective date: one value, LEGAL_EFFECTIVE_DATE in site.config.mjs (launch day).
if (!LEGAL_EFFECTIVE_DATE) blockers.push('LEGAL_EFFECTIVE_DATE is empty in site.config.mjs: set it to the launch date (YYYY-MM-DD) before the production deploy (docs/launch-runbook.md step 2.3).');

const draftInBuild = pages.filter((p) => p.html.includes('data-draft='));
if (draftInBuild.length) {
  const how = process.env.CONTEXT === 'production' ? '' : ' (this dist was not built with CONTEXT=production; run npm run check:launch)';
  blockers.push(`Draft badges in the build on ${draftInBuild.length} pages: ${draftInBuild.map((p) => p.path).join(', ')}${how}`);
}

// 9. Lead relay (ops/lead-log/README.md): the form webhooks point at the deploy preview until launch.
notes.push(`Primary domain: in Netlify, ${new URL(SITE).host} must be the primary domain, with the bare domain redirecting to it (decided 2026-12-10; docs/launch-runbook.md section 3).`);
notes.push(`Lead relay: at launch, change the 3 Netlify form webhooks (estimate, contact, checklist-request) from the deploy preview to ${SITE}/api/lead-hook (the primary www address; it must not redirect, so never the bare domain). Keep the JWS secret token. Also change LEAD_HOOK_URL in the Twilio Functions service (twilio/README.md) to the same address.`);

// Hidden slots (information only, not blockers).
const slotsBlock = siteTs.slice(siteTs.indexOf('export const slots'), siteTs.indexOf('export const nav'));
const offSlots = [...slotsBlock.matchAll(/^ {2}(\w+): \{\s*\n\s*enabled: false/gm)].map((m) => m[1]);
if (offSlots.length) notes.push(`Hidden slots switched off (fine at launch if Jesse has not supplied them): ${offSlots.join(', ')}`);

console.log(`\ncheck:launch for ${SITE}  (${pages.length} built pages)\n`);
if (notes.length) { console.log('Notes:'); notes.forEach((n) => console.log(`  - ${n}`)); console.log(''); }
if (warnings.length) { console.log(`Warnings (${warnings.length}):`); warnings.forEach((w) => console.log(`  - ${w}`)); console.log(''); }
if (blockers.length) {
  console.log(`NOT READY. ${blockers.length} launch blocker(s):`);
  blockers.forEach((b, i) => console.log(`  ${i + 1}. ${b}`));
  console.log('');
  process.exit(1);
}
console.log('READY: no launch blockers found.\n');
