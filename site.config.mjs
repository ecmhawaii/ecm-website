// One place for site-wide settings shared by astro.config.mjs and the pages.
// Plain JS so the Astro config and Node scripts can both import it.

// Canonical origin. www is the primary domain (decided 2026-12-10); the bare domain redirects to it
// in Netlify. Change it only here (and the Sitemap line in public/robots.launch.txt).
export const SITE = 'https://www.ecmhawaii.com';

// true adds a noindex tag to every page while the site is a draft. Turned off for launch on 2026-12-13.
export const SITE_NOINDEX = false;

// Effective date of the privacy policy and the terms (/privacy and /terms), as 'YYYY-MM-DD'.
// Set it to the launch date before the production deploy (docs/launch-runbook.md, step 2.3).
// While it is '', neither page shows a date line, a production build prints a warning and
// check:launch reports it. One value for both pages: src/content/legal.ts reads it.
export const LEGAL_EFFECTIVE_DATE = '2026-12-14';

// Effective date of the privacy policy alone, when it changes after launch (the terms keep the date
// above). Set it to the day the change goes live.
export const PRIVACY_EFFECTIVE_DATE = '2026-12-22';
