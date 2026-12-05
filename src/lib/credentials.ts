// Credential lines for the trust strip and the About page (all confirmed, src/content/site.ts).
// `draft` stays so a future unconfirmed line can carry a Draft badge (src/lib/draft.ts).
// Only import in page or component frontmatter.
import { credentials, slots } from '../content/site';
import type { Confirmable } from './draft';

export type CredentialItem = { text: string; draft?: Confirmable };

export function credentialItems(): CredentialItem[] {
  const items: CredentialItem[] = [];
  for (const text of credentials) items.push({ text });
  if (slots.insurance.enabled && slots.insurance.text) items.push({ text: slots.insurance.text });
  return items;
}
