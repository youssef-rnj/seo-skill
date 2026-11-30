// robots.txt parsing and matching (RFC 9309 as implemented by Google: the crawler follows the one
// group that names it, else "*"; longest matching rule wins; Allow wins a tie).

export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let group = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'sitemap') {
      sitemaps.push(value);
      continue;
    }
    if (key === 'user-agent') {
      if (!lastWasAgent) {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === 'allow' || key === 'disallow') && group) {
      if (value) group.rules.push({ allow: key === 'allow', path: value });
      lastWasAgent = false;
    } else lastWasAgent = false;
  }
  return { groups, sitemaps };
}

export function groupFor(robots, agent) {
  const a = agent.toLowerCase();
  const own = robots.groups.filter((g) => g.agents.includes(a));
  if (own.length) return { agent: a, rules: own.flatMap((g) => g.rules), own: true };
  return { agent: '*', rules: robots.groups.filter((g) => g.agents.includes('*')).flatMap((g) => g.rules), own: false };
}

export function robotsAllows(robots, agent, pathAndQuery) {
  const { rules } = groupFor(robots, agent);
  let best = null;
  for (const r of rules) {
    const anchored = r.path.endsWith('$');
    const body = anchored ? r.path.slice(0, -1) : r.path;
    const re = new RegExp('^' + body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + (anchored ? '$' : ''));
    if (!re.test(pathAndQuery)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

// Documented crawlers (sources in references/ai-search.md, checked 2026-11-25).
// `purpose`: search = builds a search/answer index; training = collects data for model training;
// user = fetches a page because a user asked (robots.txt may not apply); control = robots token only.
// User-agent strings are close to the operators' published strings; firewalls that verify IP ranges
// can still treat the real crawler differently, so live access results are indicative.
export const CRAWLERS = [
  { token: 'Googlebot', purpose: 'search', ua: 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
  { token: 'Bingbot', purpose: 'search', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/140.0.0.0 Safari/537.36' },
  { token: 'OAI-SearchBot', purpose: 'search', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot' },
  { token: 'PerplexityBot', purpose: 'search', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)' },
  { token: 'Claude-SearchBot', purpose: 'search', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)' },
  { token: 'GPTBot', purpose: 'training', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.1; +https://openai.com/gptbot' },
  { token: 'ClaudeBot', purpose: 'training', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)' },
  { token: 'CCBot', purpose: 'training', ua: 'CCBot/2.0 (https://commoncrawl.org/faq/)' },
  { token: 'Google-Extended', purpose: 'control', ua: null },
  { token: 'ChatGPT-User', purpose: 'user', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot' },
  { token: 'Perplexity-User', purpose: 'user', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)' },
  { token: 'Claude-User', purpose: 'user', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)' },
];
