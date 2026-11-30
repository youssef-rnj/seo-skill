// Reads the machine-readable part of seo/facts.md and compares JSON-LD and visible text with it.
// Format (see templates/facts.md): lines "- key: value" inside the "## Machine-readable" section.
// Keys: name, legalName, telephone, email, streetAddress, postalCode, addressLocality, addressCountry,
// url, sameAs (repeat the line once per profile).
import { walkJsonld } from './html.mjs';

export function parseFacts(markdown) {
  const section = markdown.split(/^##\s+Machine-readable\s*$/im)[1]?.split(/^##\s/m)[0] ?? markdown;
  const facts = { sameAs: [] };
  for (const line of section.split(/\r?\n/)) {
    const m = line.match(/^\s*[-*]\s*([A-Za-z]+)\s*:\s*(.+?)\s*$/);
    if (!m) continue;
    const [, key, value] = m;
    if (/^(TO VERIFY|À VÉRIFIER|\[.*\])$/i.test(value)) continue;
    if (key === 'sameAs') facts.sameAs.push(value);
    else facts[key] = value;
  }
  return facts;
}

export const digits = (s = '') => String(s).replace(/\D/g, '');
// Compares phone numbers on their last 9 digits so +32 474 03 22 66 and 0474 03 22 66 match.
export const samePhone = (a, b) => digits(a).slice(-9) === digits(b).slice(-9) && digits(a).length >= 8;
export const norm = (s = '') =>
  String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const normUrl = (u = '') => String(u).trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();

const isEntity = (n) => {
  const types = [].concat(n['@type'] || []).join(' ');
  return !/^(Person|PostalAddress|ContactPoint|GeoCoordinates|ImageObject|ListItem|BreadcrumbList|WebSite|WebPage|Offer|Country|City|Place)$/.test(types) && (n.telephone || n.address || n.logo);
};

// Returns a list of { check, ok, detail } comparisons for one page.
export function compareFacts(facts, jsonldBlocks, pageText) {
  const out = [];
  const entities = [];
  for (const block of jsonldBlocks) {
    let data;
    try {
      data = JSON.parse(block);
    } catch {
      continue;
    }
    walkJsonld(data, (n) => {
      if (isEntity(n)) entities.push(n);
    });
  }
  for (const e of entities) {
    const label = `${[].concat(e['@type']).join('+')}${e['@id'] ? ` ${e['@id']}` : ''}`;
    if (facts.telephone && e.telephone) out.push({ check: 'facts-phone', ok: samePhone(facts.telephone, e.telephone), detail: `${label}: telephone "${e.telephone}" vs facts "${facts.telephone}"` });
    const a = e.address && typeof e.address === 'object' ? e.address : null;
    if (facts.streetAddress && a?.streetAddress) {
      const ok = norm(a.streetAddress) === norm(facts.streetAddress) && (!facts.postalCode || !a.postalCode || digits(a.postalCode) === digits(facts.postalCode));
      out.push({ check: 'facts-address', ok, detail: `${label}: "${a.streetAddress} ${a.postalCode ?? ''} ${a.addressLocality ?? ''}" vs facts "${facts.streetAddress} ${facts.postalCode ?? ''} ${facts.addressLocality ?? ''}"` });
    }
    if (facts.name && e.name && (e.logo || (e['@id'] || '').includes('#organization'))) {
      const ok = [facts.name, facts.legalName].filter(Boolean).some((n) => norm(n) === norm(e.name));
      out.push({ check: 'facts-name', ok, detail: `${label}: name "${e.name}" vs facts "${facts.name}"` });
    }
    if (facts.sameAs.length && e.sameAs && (e.logo || (e['@id'] || '').includes('#organization'))) {
      const allowed = new Set(facts.sameAs.map(normUrl));
      const extra = [].concat(e.sameAs).filter((u) => !allowed.has(normUrl(u)));
      out.push({ check: 'facts-sameas', ok: extra.length === 0, detail: extra.length ? `${label}: sameAs not in facts: ${extra.join(', ')}` : `${label}: all sameAs listed in facts` });
    }
  }
  if (facts.telephone) {
    // Last 9 digits, allowing spaces, dots, dashes, slashes or brackets between them.
    const pattern = new RegExp(digits(facts.telephone).slice(-9).split('').join('[\\s./()\\-]*'));
    const visible = pattern.test(pageText);
    out.push({ check: 'facts-phone-visible', ok: visible, detail: visible ? 'phone from facts found in page text' : 'phone from facts not found in page text' });
  }
  return out;
}
