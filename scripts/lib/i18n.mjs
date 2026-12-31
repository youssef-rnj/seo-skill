// Multilingual checks: hreflang codes and return links, canonical/hreflang conflicts, declared vs detected
// language. Pure functions; seo-check.mjs fetches the pages. Rules from Google's documentation:
// developers.google.com/search/docs/specialty/international/localized-versions
import { norm } from './facts.mjs';

// ISO 639-1 language codes and ISO 3166-1 alpha-2 region codes (the formats Google documents for hreflang).
const ISO639 = new Set('aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'.split(' '));
const ISO3166 = new Set('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' '));
export const ISO_COUNTS = { languages: ISO639.size, regions: ISO3166.size };

// Returns null when valid, else the reason.
export function hreflangCodeProblem(code = '') {
  if (/^x-default$/i.test(code)) return null;
  if (code.includes('_')) return `"${code}": use a hyphen, not an underscore`;
  const m = code.match(/^([a-z]{2,3})(?:-([a-z]{4}))?(?:-([a-z]{2}|\d{3}))?$/i);
  if (!m) return `"${code}": not "language" or "language-REGION"`;
  if (!ISO639.has(m[1].toLowerCase())) return `"${code}": "${m[1]}" is not an ISO 639-1 language code`;
  if (m[3] && /^[a-z]{2}$/i.test(m[3]) && !ISO3166.has(m[3].toUpperCase())) return `"${code}": "${m[3]}" is not an ISO 3166-1 alpha-2 region${m[3].toUpperCase() === 'UK' ? ' (use GB)' : ''}`;
  return null;
}
export const primary = (code = '') => code.toLowerCase().split('-')[0];

// Stop words in normalised form (accents removed, lower case). Shared words count for several languages;
// the score is relative, so only the distinctive words decide.
const STOP = {
  en: 'the and of to in is that for it with as was on are this be by you not or have from at which but they their will can an we our your',
  fr: 'le la les de des du et est en une un pour que qui dans par sur au aux pas plus vous nous ce cette avec son ses sont ou mais leur votre notre',
  nl: 'de het een en van in is dat op te voor met zijn niet aan er die ook als bij maar wordt naar om uw onze wij hun dit worden kan',
  de: 'der die das und ist nicht mit den von zu ein eine im fur auf dem des sich auch es wir sie werden ihre oder sind wird bei',
  es: 'el la los las de que y en un una por con para es del se no al lo como mas su sus sobre este esta son pero nuestro',
  it: 'il lo la gli le di che e un una per con non sono della del nel alla anche come piu questo questa nostro sua alle dei',
  pt: 'o a os as de que e um uma para com nao do da em no na por mais se sao dos das nosso sua ao pelo pela',
};
const STOPSETS = Object.fromEntries(Object.entries(STOP).map(([k, v]) => [k, new Set(v.split(' '))]));
const SCRIPTS = [
  ['ar', /[؀-ۿ]/g],
  ['he', /[֐-׿]/g],
  ['el', /[Ͱ-Ͽ]/g],
  ['ru', /[Ѐ-ӿ]/g],
  ['ja', /[぀-ヿ]/g],
  ['ko', /[가-힯]/g],
  ['zh', /[一-鿿]/g],
];

// Detects the main language of a text. Returns { lang, confidence: 'high'|'low', words } or null when the
// text is too short (< 40 words). Non-Latin scripts are decided by script; ru = any Cyrillic text.
export function detectLanguage(text = '') {
  const letters = (text.match(/\p{L}/gu) || []).length;
  if (letters < 120) return null;
  for (const [lang, re] of SCRIPTS) {
    const n = (text.match(re) || []).length;
    if (n / letters > 0.3) return { lang, confidence: lang === 'ru' ? 'low' : 'high', words: null };
  }
  const tokens = norm(text).split(' ').filter(Boolean);
  if (tokens.length < 40) return null;
  const scores = Object.entries(STOPSETS)
    .map(([lang, set]) => [lang, tokens.filter((t) => set.has(t)).length / tokens.length])
    .sort((a, b) => b[1] - a[1]);
  const [[lang, top], [, second]] = scores;
  if (top < 0.04) return null;
  return { lang, confidence: top >= 0.08 && top >= second * 1.5 ? 'high' : 'low', words: tokens.length };
}

// pages: Map url → { url, status, finalUrl, noindex, canonical, lang, hreflang: [{lang, href}], textLang }
// Returns { code, target, return, canonical, xDefault, langMismatch } lists of { url, detail, confidence? }.
export function hreflangIssues(pages) {
  const out = { code: [], target: [], return: [], canonical: [], xDefault: [], langMismatch: [], unknownTargets: 0 };
  for (const p of new Set(pages.values())) {
    if (p.status !== 200 || p.noAnalysis) continue;
    if (p.hreflang?.length) {
      const byCode = new Map();
      for (const h of p.hreflang) {
        const problem = hreflangCodeProblem(h.lang);
        if (problem) out.code.push({ url: p.url, detail: problem });
        if (!h.href) out.code.push({ url: p.url, detail: `"${h.lang}" alternate has no valid URL (href="${String(h.raw ?? '').slice(0, 120)}")` });
        const k = h.lang.toLowerCase();
        if (byCode.has(k) && byCode.get(k) !== h.href) out.code.push({ url: p.url, detail: `"${h.lang}" points to two URLs: ${byCode.get(k)} and ${h.href}` });
        byCode.set(k, h.href);
      }
      if (!p.hreflang.some((h) => h.lang.toLowerCase() === 'x-default')) out.xDefault.push({ url: p.url, detail: 'no x-default alternate (optional)' });
      if (p.canonical && p.canonical !== p.url) out.canonical.push({ url: p.url, detail: `has hreflang alternates but its canonical is ${p.canonical}; hreflang should connect canonical URLs` });
      for (const h of p.hreflang) {
        if (!h.href || h.href === p.url) continue;
        const a = pages.get(h.href);
        // Not fetched, rate limited, or no answer at all (network error): unknown, never a failure.
        if (!a || !a.status || a.status === 429) {
          out.unknownTargets++;
          continue;
        }
        if (a.status !== 200 || (a.finalUrl && a.finalUrl !== h.href)) out.target.push({ url: p.url, detail: `alternate ${h.lang} ${h.href} answers ${a.status}${a.finalUrl && a.finalUrl !== h.href ? ` via redirect to ${a.finalUrl}` : ''}` });
        else if (a.noindex) out.target.push({ url: p.url, detail: `alternate ${h.lang} ${h.href} has noindex` });
        else if (a.canonical && a.canonical !== h.href) out.target.push({ url: p.url, detail: `alternate ${h.lang} ${h.href} is not canonical (canonical ${a.canonical})` });
        else if (!(a.hreflang || []).some((x) => x.href === p.url)) out.return.push({ url: p.url, detail: `${h.href} (${h.lang}) does not link back to ${p.url}` });
      }
      const self = p.hreflang.find((h) => h.href === p.url);
      if (self && p.lang && primary(self.lang) !== 'x' && primary(self.lang) !== primary(p.lang))
        out.langMismatch.push({ url: p.url, detail: `hreflang declares this page as "${self.lang}" but <html lang="${p.lang}">`, confidence: 'high' });
    }
    if (p.lang && p.textLang?.confidence === 'high' && p.textLang.lang !== primary(p.lang))
      out.langMismatch.push({ url: p.url, detail: `<html lang="${p.lang}"> but the main text reads as "${p.textLang.lang}" (stop-word detection, ${p.textLang.words ?? 'script'} words)`, confidence: 'medium' });
  }
  return out;
}

// Language versions found on the site: from hreflang sets and from language path prefixes (/fr/, /en-gb/).
export function siteLanguages(urls, pages) {
  const fromHreflang = new Set();
  for (const p of pages) for (const h of p.hreflang || []) if (h.lang.toLowerCase() !== 'x-default') fromHreflang.add(h.lang.toLowerCase());
  const prefixes = new Map();
  for (const u of urls) {
    try {
      const seg = new URL(u).pathname.split('/')[1] || '';
      if (/^[a-z]{2}(-[a-z]{2})?$/i.test(seg) && ISO639.has(primary(seg))) prefixes.set(seg.toLowerCase(), (prefixes.get(seg.toLowerCase()) || 0) + 1);
    } catch {}
  }
  const htmlLangs = new Set(pages.map((p) => p.lang && p.lang.toLowerCase()).filter(Boolean));
  return { hreflang: [...fromHreflang].sort(), pathPrefixes: Object.fromEntries([...prefixes].sort()), htmlLang: [...htmlLangs].sort(), multilingual: fromHreflang.size > 1 || prefixes.size > 1 || new Set([...htmlLangs].map(primary)).size > 1 };
}
