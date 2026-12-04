// One place for site-wide settings shared by astro.config.mjs and the pages.
// Plain JS so the Astro config and Node scripts can both import it.

// Canonical origin. The PM decides www or bare domain at launch; change it only here.
export const SITE = 'https://ecmhawaii.com';

// REMOVE AT LAUNCH: true adds a noindex tag to every page while the site is a draft.
export const SITE_NOINDEX = true;

// Effective date of the privacy policy and the terms (/privacy and /terms), as 'YYYY-MM-DD'.
// Set it to the launch date before the production deploy (docs/launch-runbook.md, step 2.3).
// While it is '', neither page shows a date line, a production build prints a warning and
// check:launch reports it. One value for both pages: src/content/legal.ts reads it.
export const LEGAL_EFFECTIVE_DATE = '';
