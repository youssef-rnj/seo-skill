// Structured data checks beyond "the JSON parses": properties Google lists as REQUIRED for a rich result
// type (developers.google.com/search/docs/appearance/structured-data/search-gallery, checked 2026-11-30),
// and article signals (author, dates) Google lists as recommended. The Rich Results Test stays the
// reference: these checks only catch omissions early. Types with no required property (Article,
// Organization, WebSite) are not listed.
import { walkJsonld } from './html.mjs';

const has = (n, k) => n[k] !== undefined && n[k] !== null && n[k] !== '' && !(Array.isArray(n[k]) && !n[k].length);
const anyOf = (...keys) => ({ test: (n) => keys.some((k) => has(n, k)), label: keys.join(' or ') });
const req = (k) => ({ test: (n) => has(n, k), label: k });

// LocalBusiness and the subtypes sites use most; any other type ending in Store/Restaurant/Business counts too.
const LOCAL = new Set('LocalBusiness ProfessionalService LegalService Attorney Notary AccountingService FinancialService InsuranceAgency RealEstateAgent TravelAgency EmploymentAgency Dentist Physician MedicalBusiness MedicalClinic Pharmacy Optician HealthAndBeautyBusiness HairSalon BeautySalon DaySpa NailSalon HomeAndConstructionBusiness Electrician Plumber HVACBusiness HousePainter Locksmith RoofingContractor GeneralContractor MovingCompany HousekeepingService AutomotiveBusiness AutoRepair AutoDealer AutoBodyShop FoodEstablishment Restaurant CafeOrCoffeeShop Bakery BarOrPub FastFoodRestaurant LodgingBusiness Hotel BedAndBreakfast ChildCare SportsActivityLocation ExerciseGym ShoppingCenter Store DryCleaningOrLaundry Library AnimalShelter VeterinaryCare'.split(' '));
const isLocal = (t) => LOCAL.has(t) || /(Store|Restaurant)$/.test(t);

export const REQUIRED = {
  BreadcrumbList: [req('itemListElement')],
  Event: [req('name'), req('startDate'), req('location')],
  FAQPage: [req('mainEntity')],
  Question: [req('name'), req('acceptedAnswer')],
  JobPosting: [req('title'), req('description'), req('datePosted'), req('hiringOrganization'), anyOf('jobLocation', 'applicantLocationRequirements')],
  LocalBusiness: [req('name'), req('address')],
  Product: [req('name'), anyOf('offers', 'review', 'aggregateRating')],
  Recipe: [req('name'), req('image')],
  VideoObject: [req('name'), req('thumbnailUrl'), req('uploadDate')],
  SoftwareApplication: [req('name'), req('offers'), anyOf('aggregateRating', 'review')],
  Dataset: [req('name'), req('description')],
};
const ARTICLE = new Set(['Article', 'BlogPosting', 'NewsArticle', 'TechArticle', 'ScholarlyArticle', 'Report']);

const typesOf = (n) => [].concat(n['@type'] || []).map(String);
// A node with an @id and at most one other property is a reference to an entity described elsewhere, and so is a
// node given only by its url: Google's product variant examples list variants on other pages as {"url": …} in hasVariant.
const isReference = (n) => {
  const props = Object.keys(n).filter((k) => !k.startsWith('@'));
  return (n['@id'] && props.length <= 1) || (props.length === 1 && props[0] === 'url');
};
// The thing a Review or AggregateRating is about is named there, not described: its own rich result rules don't apply.
const REVIEWS = new Set(['Review', 'AggregateRating', 'Rating']);

// Collects every node with an @id across the page's JSON-LD blocks, so references resolve between blocks.
export function idIndex(blocks) {
  const index = new Map();
  // Keep the most complete node for each @id (a bare {"@id": …} reference never replaces a definition).
  const size = (n) => Object.keys(n).filter((k) => !k.startsWith('@')).length;
  for (const b of blocks) walkJsonld(b, (n) => {
    if (n['@id'] && size(n) > (index.has(n['@id']) ? size(index.get(n['@id'])) : 0)) index.set(n['@id'], n);
  });
  return index;
}

// Walks nodes with the chain of @types above them.
function walkWithParents(node, fn, parents = []) {
  if (Array.isArray(node)) return node.forEach((n) => walkWithParents(n, fn, parents));
  if (!node || typeof node !== 'object') return;
  fn(node, parents);
  const next = [...parents, ...typesOf(node)];
  for (const v of Object.values(node)) if (v && typeof v === 'object') walkWithParents(v, fn, next);
}

// Returns { required: [{ type, missing, id }], article: [{ type, missing, id }], context: [problem] }
// for one parsed JSON-LD block. `index` (from idIndex) resolves @id references to other blocks.
export function checkStructuredData(data, index = new Map()) {
  const out = { required: [], article: [], context: [] };
  const roots = Array.isArray(data) ? data : [data];
  for (const r of roots) {
    const ctx = r?.['@context'] === undefined || r?.['@context'] === '' ? '' : JSON.stringify(r['@context']);
    if (r && typeof r === 'object' && !/schema.org/i.test(ctx)) out.context.push(`@context is ${ctx || 'missing'} (expected https://schema.org)`);
  }
  const named = (a) => a && (typeof a === 'string' || has(a, 'name') || (a['@id'] && has(index.get(a['@id']) || {}, 'name')));
  walkWithParents(data, (n, parents) => {
    if (isReference(n) || REVIEWS.has(parents.at(-1))) return;
    for (const t of typesOf(n)) {
      const rules = REQUIRED[t] ?? (isLocal(t) ? REQUIRED.LocalBusiness : null);
      if (rules) {
        const missing = rules.filter((r) => !r.test(n)).map((r) => r.label);
        if (missing.length) out.required.push({ type: t, missing, id: n['@id'] || n.name || '' });
      }
      // Breadcrumb items need a position and a name (on the item or its target); ItemList items do not.
      if (t === 'ListItem' && parents.at(-1) === 'BreadcrumbList') {
        const missing = [...(has(n, 'position') ? [] : ['position']), ...(has(n, 'name') || (n.item && typeof n.item === 'object' && has(n.item, 'name')) ? [] : ['name'])];
        if (missing.length) out.required.push({ type: 'ListItem', missing, id: typeof n.item === 'string' ? n.item : n.item?.['@id'] || '' });
      }
      // Articles listed inside an ItemList (blog index) are summaries: only standalone articles are checked.
      if (ARTICLE.has(t) && !parents.some((p) => p === 'ItemList' || p === 'ListItem')) {
        const author = [].concat(n.author || []).filter(named);
        const missing = [...(author.length ? [] : ['author.name']), ...(has(n, 'datePublished') ? [] : ['datePublished']), ...(has(n, 'headline') ? [] : ['headline'])];
        if (missing.length) out.article.push({ type: t, missing, id: n['@id'] || n.headline || '' });
      }
    }
  });
  return out;
}
