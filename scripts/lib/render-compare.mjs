// Head signals that JavaScript changes after the page loads: the canonical URL and <html lang>. A crawler that does
// not run JavaScript keeps the server value; Google renders and may see the other one. Pure function: both inputs are
// parseHtml() results (raw server HTML, and the DOM after rendering). Used by seo-render.mjs.
//
// Google Search Central, JavaScript SEO basics ("Properly inject the rel=canonical link tag"): JavaScript may add a
// canonical, but it must be the only one; changing an existing canonical or creating several "may lead to
// unexpected results".

const norm = (s) => String(s ?? '').trim().toLowerCase();

export function headSignalChanges(raw, rendered) {
  const out = [];
  const before = [...new Set(raw?.canonicals ?? [])].sort();
  const after = [...new Set(rendered?.canonicals ?? [])].sort();
  const list = (a) => (a.length ? a.join(', ') : 'none');
  if (!before.length && after.length === 1) {
    out.push({ check: 'render-canonical', result: 'info', detail: `canonical added only by JavaScript (${after[0]}): Google accepts it when it is the only one, crawlers that do not run JavaScript see none`, data: { raw: before, rendered: after } });
  } else if (before.join(' ') === after.join(' ')) {
    out.push({ check: 'render-canonical', result: 'pass', detail: `canonical unchanged by JavaScript (${list(before)})`, data: { raw: before, rendered: after } });
  } else {
    const how = after.length > 1 ? `${after.length} different canonicals after rendering` : !after.length ? 'canonical removed by JavaScript' : 'canonical changed by JavaScript';
    out.push({ check: 'render-canonical', result: 'fail', detail: `${how}: server HTML ${list(before)}, rendered ${list(after)}`, data: { raw: before, rendered: after } });
  }
  const langBefore = norm(raw?.lang);
  const langAfter = norm(rendered?.lang);
  if (!langBefore && langAfter) {
    out.push({ check: 'render-lang', result: 'info', detail: `lang set only by JavaScript ("${langAfter}"): the server HTML has none (see the lang check)`, data: { raw: null, rendered: langAfter } });
  } else if (langBefore === langAfter) {
    out.push({ check: 'render-lang', result: 'pass', detail: `lang unchanged by JavaScript (${langBefore || 'none'})`, data: { raw: langBefore || null, rendered: langAfter || null } });
  } else {
    out.push({ check: 'render-lang', result: 'fail', detail: `lang changed by JavaScript: server HTML "${langBefore}", rendered "${langAfter || 'none'}"`, data: { raw: langBefore, rendered: langAfter || null } });
  }
  return out;
}
