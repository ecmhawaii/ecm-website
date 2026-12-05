import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { SITE, LEGAL_EFFECTIVE_DATE } from './site.config.mjs';
import { draftPaths } from './src/content/site.ts';
import { legalPages } from './src/content/legal.ts';
import { readiness } from './src/content/readiness.ts';
import { noRepeatPhotos } from './scripts/photo-checks.mjs';
import { photoPlaceholders } from './scripts/placeholders.mjs';

// Unconfirmed pages (confirm:false) stay out of the sitemap; production does not build them at all.
const excluded = ['/thank-you', ...draftPaths, ...[...legalPages, readiness].filter((p) => !p.confirm).map((p) => p.path)];
// Printable checklists are noindex and never in the sitemap.
const excludedPrefixes = ['/checklists/'];

// A production build (CONTEXT=production, as on Netlify's live deploy and npm run check:launch)
// with no privacy and terms effective date prints a loud warning at the start and at the end.
// It warns only, so an early production build still works; check:launch blocks on it.
function legalDateWarning() {
  const say = () => {
    if (process.env.CONTEXT !== 'production' || LEGAL_EFFECTIVE_DATE) return;
    const bar = '!'.repeat(78);
    console.warn(`\n${bar}\n!!  WARNING: LEGAL_EFFECTIVE_DATE is not set in site.config.mjs.\n!!  /privacy and /terms have no effective date in this production build.\n!!  Set it to the launch date (YYYY-MM-DD) before the production deploy.\n!!  See docs/launch-runbook.md step 2.3.\n${bar}\n`);
  };
  return { name: 'legal-date-warning', hooks: { 'astro:build:start': say, 'astro:build:done': say } };
}

export default defineConfig({
  output: 'static',
  site: SITE,
  // Pages build as /services.html etc. so URLs have no trailing slash on Netlify.
  build: {
    format: 'file',
    // Keep all CSS in files so the Content-Security-Policy can stay strict (no inline styles).
    inlineStylesheets: 'never',
  },
  // Keep scripts and small assets as files too (no inline scripts or data URIs).
  vite: { build: { assetsInlineLimit: 0 } },
  trailingSlash: 'never',
  integrations: [
    legalDateWarning(),
    // Writes src/styles/photo-placeholders.css (one gradient per photo) before the build.
    photoPlaceholders(),
    // Fails the build if one source photo renders twice on a page (scripts/photo-checks.mjs).
    noRepeatPhotos(),
    sitemap({
      // Thank you page and any guide still marked DRAFT stay out of the sitemap.
      filter: (page) => {
        const path = new URL(page).pathname.replace(/\/$/, '') || '/';
        return !excluded.includes(path) && !excludedPrefixes.some((p) => path.startsWith(p));
      },
    }),
  ],
});
