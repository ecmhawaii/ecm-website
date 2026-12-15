# Post-launch audit, www.ecmhawaii.com

Run: overnight 2026-12-15 (site live since 2026-12-14). Unattended. Branch `claude/upbeat-cerf-iqrowx`.

**Read this first:** this session's network proxy refused www.ecmhawaii.com, so the audit could not reach the live site at all. The brief said not to request new hosts, so none was requested. Every check below ran against a local production build of `main` at `ae4a0b9` (the commit Netlify deployed), built the same way Netlify builds it (`CONTEXT=production`, `npm run check:launch`). It was served by a small local server that copies Netlify's clean URLs and applies `public/_headers`. Anything only the live server can answer (real status codes, redirect chains, served headers, external links, real network speed) is listed under "Skipped" with copy-paste commands for checking it in the morning.

Severity: **High** = could cost leads or put a wrong fact in front of clients. **Medium** = hurts search or trust, fix soon. **Low** = tidy-up. **Info** = no action needed.

## Top 10 findings

| # | Severity | Page | Issue | Fix | Fixed in this PR |
| --- | --- | --- | --- | --- | --- |
| 1 | High | Whole site | Production was not reachable from this session, so nothing was checked against the live site: status codes, redirects, served security headers, the 41 external source links. | Run the commands under "Skipped" or allow www.ecmhawaii.com for the next audit session. | No (needs Ellard) |
| 2 | High | Footer on every page, home FAQ, /services, /commercial-tenant-improvements, 2 guides | The site shows license **CT-37929**. ECM's workspace instructions say to use **BC-37929** on contracts and bids. A code comment in `src/content/site.ts` says the DCCA public license search lists CT-37929, and that BC-37929 returns no result there. One of the two is wrong. | Jesse checks the DCCA record and confirms the right number. Then update the site or the workspace instructions, whichever is wrong. This is a licensing matter, so flag it to Jesse's attorney if contracts or bids have gone out with the other number. | No (needs Jesse) |
| 3 | Medium | /, /adu-oahu, /custom-homes, /remodeling, /commercial-tenant-improvements | Titles are 66 to 82 characters. Google cuts them at about 60, so "Elite Construction Management" is cut off in results. The guides already leave off the business name and are 45 to 55. | Choose one: (a) drop " \| Elite Construction Management" from the four service pages, as the guides do (34 to 50 characters; Google shows the site name separately), or (b) keep them as they are. The 2026-11-24 audit asked to keep the business name, so this is a wording call and was not changed. | No (needs Ellard) |
| 4 | Low | 5 pages: /contact, /start-your-project, /subcontractors, /thank-you, /tools/project-readiness | Each page's script was written after `</html>`, which is invalid HTML. Browsers recover, but validators flag it. | Moved each `<script>` inside the page layout so it renders inside `<body>`. Same script files, same behavior (checked below). | **Yes** |
| 5 | Low | /thank-you | The "Open your checklist" button starts with `href="/checklists"`, which is a 404. The script swaps in the right checklist, and the box is hidden unless the script runs, so visitors do not see it. The page is noindex, nofollow. | When the checklist hold lifts, change the starting link to a real page, for example `/guides`. | No (checklist flow is on hold for Bleys) |
| 6 | Low | /checklists/* (4 pages) | Same script-after-`</html>` issue as #4. | Same one-line move in `src/pages/checklists/[slug].astro` when the hold lifts. | No (on hold) |
| 7 | Low | /portfolio (also /, /remodeling) | Lighthouse: phone-sized grid photos are sent about 4 to 5 times larger than they are shown. Estimated saving is 133 KiB on /portfolio and 41 KiB on the home page. | Tighten the `sizes` and `widths` passed to `PhotoSlot` for grid cards. This is not on the list of safe fixes, so it is report only. | No |
| 8 | Low | / (hero) | The hero source photo is 922 x 691. On phones that is fine: 800w file, 71 KB, LCP 1.8 s simulated. On desktop screens 1366 to 1920 px wide, the 100 KB 922w file is stretched up to 2x and looks soft. | Use a larger original of the same photo if Jesse has one. | No (photos on hold) |
| 9 | Low | Security headers | All six requested headers are set in `public/_headers`, but the live responses could not be checked. Optional additions are below. | Header lines are in section 6. Nothing was changed, as instructed. | No (report only) |
| 10 | Info | 12 pages x 2 widths, plus all 6 estimate steps | axe found 0 violations (WCAG 2.0 to 2.2 A and AA, plus best practice). Lighthouse accessibility was 100 on all 6 pages. 66 text items over gradient backgrounds or overlapping elements could not be machine-checked for contrast. | Optional: eyeball contrast on the hero and over photo placeholders. | n/a |

Counts: **High 2, Medium 1, Low 6, Info 1** in the table. The detail sections add more Info notes.

## 1. Crawl, status codes, links, sitemap

Live crawl: **skipped** (host blocked). Local production build:

- 25 pages built. The sitemap index points to one sitemap (`sitemap-0.xml`) with 19 URLs, all `https://www.ecmhawaii.com/...`, no trailing slashes. Every URL in it is built.
- Left out of the sitemap, correctly: /404, /thank-you and the 4 /checklists/* pages (all noindex). Nothing is wrongly listed or wrongly missing. /tools/project-readiness is in the sitemap and indexable. That is fine now that it is published, but it is new since the last audit, so it is mentioned here.
- The sitemap has no `<lastmod>` dates. That is Info only: Google mostly ignores them unless they are accurate.
- Internal links: every `<a>`, `<link>` and form action, including `#fragment` targets, on 25 pages. **One broken link:** /thank-you, "Open your checklist", to `/checklists` (finding #5). No links to `.html` URLs or URLs with trailing slashes. No missing image, script or srcset files.
- Redirects set in the repo: `https://ecmhawaii.netlify.app/*` goes to `https://www.ecmhawaii.com/:splat` (301, forced), and `/sitemap.xml` goes to `/sitemap-index.xml` (301). The bare domain to www redirect is set in Netlify, not the repo. Live chains are not checked (see "Skipped").
- External links: 41 unique, all in the 4 guides' Sources sections (cca.hawaii.gov, capitol.hawaii.gov, honolulu.gov, rlb.com, law.cornell.edu and others). **Not checked:** those hosts are blocked too.
- Business name, phone and location are the same on all 25 pages: "Elite Construction Management", (808) 289-9818 / tel:+18082899818 / +1-808-289-9818 in JSON-LD, "Kapolei, Hawaii" (CLAUDE.md rule 7).

## 2. Per-page head and headings

Every page has `lang="en"`, a viewport tag, exactly one H1 and **no skipped heading levels**. Canonicals point to the page itself and match `og:url` on every page except /404, which has no canonical on purpose. Titles and descriptions are all unique. All pages have the full Open Graph set (type, site_name, locale, title, description, url, image 1200x630, image size and alt) and the Twitter card tags. The share image and the JSON-LD logo files both exist in the build.

| Page | Title chars | Desc chars | H1s | Canonical | Robots | In sitemap | JSON-LD types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| / | 71 | 123 | 1 | self | index (no tag) | yes | GeneralContractor, FAQPage |
| /404 | 46 | 29 | 1 | none | index (no tag) | no | GeneralContractor |
| /about | 37 | 102 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |
| /adu-oahu | 66 | 147 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList, FAQPage |
| /checklists/adu-oahu | 69 | 95 | 1 | self | noindex, nofollow | no | GeneralContractor, BreadcrumbList |
| /checklists/bathroom-remodel-cost-honolulu | 72 | 118 | 1 | self | noindex, nofollow | no | GeneralContractor, BreadcrumbList |
| /checklists/cost-to-build-a-house-in-hawaii | 75 | 105 | 1 | self | noindex, nofollow | no | GeneralContractor, BreadcrumbList |
| /checklists/hiring-a-general-contractor-in-hawaii | 81 | 89 | 1 | self | noindex, nofollow | no | GeneralContractor, BreadcrumbList |
| /commercial-tenant-improvements | 82 | 149 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList, FAQPage |
| /contact | 39 | 127 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |
| /custom-homes | 79 | 144 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList, FAQPage |
| /guides | 47 | 98 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |
| /guides/adu-ohana-unit-rules-oahu | 51 | 139 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList, Article, FAQPage |
| /guides/bathroom-remodel-cost-honolulu | 45 | 132 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList, Article, FAQPage |
| /guides/cost-to-build-a-house-in-hawaii | 54 | 138 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList, Article, FAQPage |
| /guides/hiring-a-general-contractor-in-hawaii | 55 | 139 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList, Article, FAQPage |
| /portfolio | 40 | 150 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |
| /privacy | 46 | 128 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |
| /remodeling | 77 | 151 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList, FAQPage |
| /services | 40 | 120 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |
| /start-your-project | 51 | 93 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |
| /subcontractors | 52 | 114 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |
| /terms | 37 | 113 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |
| /thank-you | 41 | 95 | 1 | self | noindex, nofollow | no | GeneralContractor, BreadcrumbList |
| /tools/project-readiness | 55 | 137 | 1 | self | index (no tag) | yes | GeneralContractor, BreadcrumbList |

Notes:

- Titles over 60 characters on indexable pages: finding #3. The checklist titles (69 to 81) are noindex and on hold.
- Short descriptions on indexable pages: /start-your-project (93), /guides (98) and /about (102). Not wrong, but Google may write its own snippet. Lengthening them means new wording, so they are left for Ellard. /404 (29) is fine because Netlify serves it with a 404 status.
- `og:url` on /404 is `https://www.ecmhawaii.com/404`. Info only.
- Images: every `<img>` has an `alt` attribute and width and height. The one exception is the /portfolio lightbox image, which is empty and `hidden` until opened and is filled by script. That is Info, no fix. Decorative images (logos next to the wordmark, blur placeholders) use `alt=""` correctly.
- Repeated alt text on the home page: 4 service photos appear twice. The second copy sits in the desktop preview panel, which is `aria-hidden="true"` on purpose (`ServicesList.astro`), and in a `<noscript>` copy. Screen readers hear each photo once. Info, no fix.

## 3. Structured data

All JSON-LD blocks on all 25 pages parse as valid JSON, and every `@type` is a real schema.org type: GeneralContractor, PostalAddress, Place, BreadcrumbList, ListItem, FAQPage, Question, Answer, Article, Organization, WebPage. Page-by-page types are in the table above.

Checked against what each page shows:

- **GeneralContractor** (every page): name, Kapolei HI address, telephone, `openingHours` Mo-Fr 07:00-17:00, and areaServed Oahu, Maui, Big Island. All of it is in the footer of every page ("Mon to Fri, 7am to 5pm", "Oahu, Maui and the Big Island"). There is no license number, rating or review in the data. Nothing claims more than the page shows.
- **FAQPage** (home, 4 service pages, 4 guides): 53 questions. Every question and answer appears on its page. The guide answers leave out the visible `[1]` citation markers, which is fine.
- **BreadcrumbList**: matches the visible breadcrumb on every page that has one.
- **Article** (4 guides): headline is the H1, with author and publisher set to the business and datePublished and dateModified. Info: there is no `image` property, which Google recommends for Article rich results. Adding one is optional.
- Info: since 2023 Google shows FAQ rich results only for government and health sites. The FAQPage data does no harm and still helps other search and answer engines.

## 4. Accessibility (axe-core 4.x in Playwright Chromium)

Tags: wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice. Mobile 390 x 844 (touch) and desktop 1366 x 900. The page was scrolled first so reveal animations had run.

| Page | Mobile | Desktop |
| --- | --- | --- |
| / | 0 violations | 0 violations |
| /start-your-project (step 1) | 0 | 0 |
| /start-your-project steps 2 to 6 (walked through, never submitted) | 0 at every step | 0 at every step |
| /contact | 0 | 0 |
| /guides/cost-to-build-a-house-in-hawaii (guide) | 0 | 0 |
| /remodeling (service page) | 0 | 0 |
| /portfolio | 0 | 0 |
| /subcontractors, /thank-you, /about, /services, /guides, /tools/project-readiness (extra) | 0 | 0 |

Violations by impact: critical 0, serious 0, moderate 0, minor 0. The same results came back on the fixed build in this PR.

Needs a human look: 66 "color-contrast" items axe could not decide on the home page and estimate page (59 over CSS gradients such as the photo placeholders, 7 overlapped by other elements). Lighthouse's own contrast check passed on all 6 pages.

All form fields have labels. Honeypot fields sit in a `display:none` wrapper with `tabindex="-1"`, so keyboard and screen reader users never reach them.

## 5. Mobile performance (Lighthouse, mobile preset, simulated slow 4G)

Run locally against the production build. The local server does not compress files, so byte totals overstate HTML, CSS and JS compared with Netlify. Timings are Lighthouse's simulation, not field data.

| Page | Perf | A11y | Best practices | SEO | LCP | FCP | TBT | CLS | Total bytes (uncompressed) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| / | 100 | 100 | 100 | 100 | 1.8 s | 1.1 s | 20 ms | 0 | 415 KiB |
| /start-your-project | 100 | 100 | 96* | 100 | 1.1 s | 1.1 s | 0 ms | 0.033 | 324 KiB |
| /contact | 100 | 100 | 100 | 100 | 1.1 s | 1.1 s | 0 ms | 0.027 | 314 KiB |
| /guides/cost-to-build-a-house-in-hawaii | 100 | 100 | 100 | 100 | 1.1 s | 1.1 s | 0 ms | 0 | 319 KiB |
| /remodeling | 100 | 100 | 100 | 100 | 1.6 s | 1.1 s | 0 ms | 0.019 | 367 KiB |
| /portfolio | 100 | 100 | 100 | 100 | 1.2 s | 1.2 s | 0 ms | 0 | 544 KiB |

\* The only best-practices failure is a console error from the step counter's `/api/f` beacon. The local test server rejects POSTs on purpose so nothing could be sent anywhere. On Netlify the function answers 204, so this is a test artifact, not a site bug.

INP needs real visitors, so Lighthouse lab runs report TBT instead. TBT is 0 to 20 ms everywhere.

**Home hero (922px photo):**

- The LCP element is the hero `<img>`, which is preloaded with `fetchpriority="high"`. The preload srcset matches the `<img>` srcset exactly, so it is not downloaded twice.
- LCP is 1.8 s (simulated). The LCP breakdown on the fast local server: TTFB 10 ms, load delay 24 ms, load 11 ms, render delay 101 ms. Almost all of the simulated 1.8 s is throttled network time for the HTML, CSS and fonts ahead of the image.
- Hero files: 640w 44 KB, 800w 71 KB (what a typical phone loads), and 922w 100 KB (phones with 3x screens, and all desktops). The 32px blur placeholder is 0.2 KB.
- The `<img>` says width 1920 and height 1439, but the file is 922 x 691. The aspect ratio is the same, so there is no layout shift. On large desktops the photo is stretched (finding #8).

Opportunities, all Low:

- Unused CSS of about 40 KiB on every page (one shared stylesheet).
- Unused JS of 53 to 84 KiB (mostly gsap, which loads after the hero on purpose).
- Oversized grid photos (finding #7).
- Render-blocking CSS of 180 to 380 ms simulated.

None of these is urgent with performance at 100.

## 6. Security headers

Live response headers: **not checked** (host blocked). This is what `public/_headers` sends for `/*` (copied into `dist/_headers` by the build):

| Header | Status in `_headers` | Value |
| --- | --- | --- |
| Strict-Transport-Security | Present | `max-age=31536000` |
| Content-Security-Policy | Present | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; upgrade-insecure-requests` |
| X-Frame-Options / frame-ancestors | Present (both) | `DENY` and `frame-ancestors 'none'` |
| X-Content-Type-Options | Present | `nosniff` |
| Referrer-Policy | Present | `strict-origin-when-cross-origin` |
| Permissions-Policy | Present | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |

The CSP was checked against the build. No page has inline scripts (JSON-LD blocks are data and CSP does not block them), inline `<style>` blocks, `style=""` attributes or `on*=` handlers. Nothing loads from another host. With these headers applied locally there were no CSP errors in the console on any tested page, and the forms and step counter worked.

Recommended lines. **None of these are in this PR**, as instructed. If Ellard wants them, add them under `/*` in `public/_headers` in a separate PR and test on a deploy preview first:

```
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()
```

- `Cross-Origin-Opener-Policy: same-origin` is safe for this site: there are no pop-up sign-ins or cross-site windows.
- The Permissions-Policy line is the current line plus `browsing-topics=()`, which opts out of Chrome's ad topics. It replaces the existing line rather than adding a second one.
- HSTS: keep `max-age=31536000` as it is. Do **not** add `includeSubDomains` or `preload` until every ecmhawaii.com subdomain, including the Hostinger mail and webmail hostnames, has been confirmed to work over HTTPS. Those are DNS and email matters (CLAUDE.md rule 9), so they are Ellard's call.
- Do not add `X-XSS-Protection`; it is obsolete.
- Check on the live site: Netlify may add its own HSTS header. If `curl -sI` shows two `strict-transport-security` lines, remove the one in `_headers`.
- Check on the live site: confirm `/api/f` and `/api/lead-hook` (Netlify Functions) responses do not need these headers. They return no HTML, so this is low risk.

## 7. Forms (rendered HTML only, nothing submitted)

| Form | Page(s) | `name` / `form-name` | Method | Action (thank you page) | Netlify attr | Honeypot |
| --- | --- | --- | --- | --- | --- | --- |
| Estimate | /start-your-project | estimate / estimate | POST | `/thank-you` | yes | `bot-field`, present, hidden |
| Contact | /contact | contact / contact | POST | `/thank-you?form=contact` | yes | `bot-field`, present, hidden |
| Subcontractor | /subcontractors | subcontractor / subcontractor | POST | `/thank-you` | yes | `bot-field`, present, hidden |
| Checklist request | /adu-oahu and the 3 guides with a checklist (hiring, cost to build, bathroom) | checklist-request / checklist-request | POST | `/thank-you?form=checklist&c=<slug>` | yes | `bot-field`, present, hidden |

The project readiness check (/tools/project-readiness) is an in-browser quiz. It has no `action` and is not a Netlify form, which is expected.

Behavior was checked on the local build before and after this PR's change, with identical results:

- Estimate steps 1 to 6 advance.
- The step counter fires one `view` beacon per step.
- The contact form's submit handler builds the email subject. The POST was intercepted locally and never sent.
- The thank-you page shows the contact wording and the right checklist link.
- No page errors.

## Fixed in this PR

1. Moved the page `<script>` block inside `<Base>` in `src/pages/contact.astro`, `start-your-project.astro`, `subcontractors.astro`, `thank-you.astro` and `tools/[tool].astro`.
   - Astro now writes the script tag inside `<body>`, not after `</html>`.
   - The JS bundles are byte-for-byte the same. Only those 5 HTML files change in `dist/`.
   - No visible wording, claims, prices, photos, hero, legal pages or checklists were touched.

## Needs a decision

- **Jesse:** which license number is right, CT-37929 (site) or BC-37929 (workspace instructions)? Finding #2. Flag for the attorney if paperwork used the wrong one.
- **Ellard:** service page titles. Drop the business name suffix or keep it? Finding #3.
- **Ellard:** whether to add the two optional header lines in a separate PR (section 6).
- **Bleys (when the checklist hold lifts):** findings #5 and #6, two one-line fixes.
- **Jesse / Ellard:** a larger original of the hero photo for desktop, if one exists (finding #8).
- **Ellard:** next audit, allow www.ecmhawaii.com (and the guide source hosts, if external link checks are wanted) in the session environment, or run the commands below.

## Skipped, and why

| Check | Why skipped | How to finish it |
| --- | --- | --- |
| Live crawl, status codes, redirect chains | Proxy refused www.ecmhawaii.com. The brief said not to request hosts. | Commands below |
| Live security headers | Same | `curl -sI https://www.ecmhawaii.com/` |
| 41 external source links in the guides | Those hosts are not allowed either | Any link checker from a normal connection |
| Live Lighthouse (real CDN, compression, real hero bytes) | Live site blocked. Lighthouse ran on the local build instead. | PageSpeed Insights on the 6 pages |
| Real INP | Needs field data from visitors | Search Console, Core Web Vitals report, after about 28 days of traffic |
| Form submissions | Not allowed by the brief | Use the test steps in `docs/launch-runbook.md` |

Commands to finish the live checks (run from any computer):

```bash
for p in / /about /adu-oahu /commercial-tenant-improvements /contact /custom-homes /guides /guides/adu-ohana-unit-rules-oahu /guides/bathroom-remodel-cost-honolulu /guides/cost-to-build-a-house-in-hawaii /guides/hiring-a-general-contractor-in-hawaii /portfolio /privacy /remodeling /services /start-your-project /subcontractors /terms /tools/project-readiness /thank-you /checklists/adu-oahu /checklists/bathroom-remodel-cost-honolulu /checklists/cost-to-build-a-house-in-hawaii /checklists/hiring-a-general-contractor-in-hawaii /no-such-page; do printf '%s ' "$p"; curl -s -o /dev/null -w '%{http_code} %{num_redirects}\n' -L "https://www.ecmhawaii.com$p"; done
```

```bash
for u in http://ecmhawaii.com/ https://ecmhawaii.com/ http://www.ecmhawaii.com/ https://ecmhawaii.netlify.app/about https://www.ecmhawaii.com/about.html https://www.ecmhawaii.com/about/ https://www.ecmhawaii.com/sitemap.xml; do echo "== $u"; curl -sI -L "$u" | grep -iE '^(HTTP|location)'; done
```

```bash
curl -sI https://www.ecmhawaii.com/ | grep -iE 'strict-transport|content-security|x-frame|x-content-type|referrer-policy|permissions-policy'
```

What good results look like:

- Every page returns 200 with 0 redirects, except /no-such-page, which returns 404.
- Each redirect in the second command takes one hop (301) and ends on `https://www.ecmhawaii.com/...` without `.html` or a trailing slash.
- The third command prints all six headers once each.
