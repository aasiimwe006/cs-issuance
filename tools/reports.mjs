/* reports.mjs — CRYPTO STATEMENTS · new issuer reports, detected by link (r493, founder 19 Dec 2026)

   Freshness change 3. Each day this job reads the issuers' own report pages that answer an ordinary request
   (no sign-in, no script, nothing behind a bot check) and keeps the list of report links each page shows.
   A link not seen before is an alert: the report is new and needs reading. It never opens a report and never
   reads a figure; every figure is still read and approved by the founder before it is filed.
     PYUSD   paxos.com/pyusd-transparency      KPMG examination PDFs (framerusercontent.com)
     PAXG    paxos.com/paxg-transparency       attestation PDFs
     RLUSD   ripple.com transparency page      attestation PDFs (cdn.sanity.io)
     USDC    circle.com/transparency           examination PDFs (hubspotusercontent)
     Tether  tether.io's own news feed         posts whose title names an attestation or assurance report (USDT, XAU₮)
     JLTXX   J.P. Morgan AM product page       the "as of" date of the month-end Portfolio Stats (a date, not the figure)
   The first read of a page is a baseline: its links are kept without alerts. After that, each new link is logged in
   'alerts' with the day seen and, when the job runs in GitHub Actions, opened as an issue in this repository so the
   founder is told by GitHub's own notification. Writes only when something changed. No dependencies (Node 20). */
import fs from 'node:fs';
const OUT = 'reports.json', today = new Date().toISOString().slice(0, 10);
const UA = { 'user-agent': 'cryptostatements-issuance (GitHub Actions; daily report-link check)', accept: '*/*' };
const PAGES = [
  { id: 'pyusd', label: 'PYUSD (Paxos)', series: ['pyusd-circulation', 'pyusd-reserves'], url: 'https://paxos.com/pyusd-transparency', rx: /https:\/\/framerusercontent\.com\/assets\/[A-Za-z0-9]+\.pdf/g },
  { id: 'paxg', label: 'PAXG (Paxos)', series: ['paxg-supply'], url: 'https://paxos.com/paxg-transparency', rx: /https:\/\/framerusercontent\.com\/assets\/[A-Za-z0-9]+\.pdf/g },
  { id: 'rlusd', label: 'RLUSD (Ripple)', series: ['rlusd-circulation', 'rlusd-reserves'], url: 'https://ripple.com/products/stablecoin/transparency/', rx: /https:\/\/cdn\.sanity\.io\/files\/[a-z0-9]+\/production\/[a-f0-9]+\.pdf/g },
  { id: 'usdc', label: 'USDC (Circle)', series: ['usdc-circulation', 'usdc-reserves'], url: 'https://www.circle.com/transparency', rx: /https:\/\/[0-9a-z.-]*hubspotusercontent[^"'\s<>)]*?\.pdf/g },
  { id: 'tether', label: 'Tether (USD₮, XAU₮)', series: ['usdt-circulation', 'xaut-supply'], url: 'https://tether.io/feed/', feed: /attestation|assurance|reserves? report|independent auditor/i },
  { id: 'jltxx', label: 'JLTXX (J.P. Morgan AM)', series: ['jltxx-aum'], url: 'https://am.jpmorgan.com/us/en/asset-management/adv/products/jpmorgan-onchain-liquidity-token-money-market-fund-token-class-46655r119.md', asof: /Fund Assets\W{0,4}\(?As of (\d\d\/\d\d\/\d{4})/gi }
];
function linksOf(p, t) {
  if (p.feed) return [...t.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map(m => { const ti = (m[0].match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '', l = (m[0].match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '';
    return p.feed.test(ti) ? { u: l.trim(), title: ti.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&#8217;/g, '’').replace(/&amp;/g, '&').trim().slice(0, 200) } : null; }).filter(x => x && /^https:\/\//.test(x.u));
  if (p.asof) { const D = [...new Set([...t.matchAll(p.asof)].map(m => m[1]))].filter(d => { const [mm, dd, yy] = d.split('/').map(Number); return new Date(Date.UTC(yy, mm, 0)).getUTCDate() === dd; });
    return D.map(d => ({ u: p.url + '#month-end-' + d.slice(6) + '-' + d.slice(0, 2) + '-' + d.slice(3, 5), title: 'Month-end Fund Assets as of ' + d })); }
  return [...new Set([...t.matchAll(p.rx)].map(m => m[0].replace(/^http:/, 'https:')))].map(u => ({ u }));
}
async function issue(title, body) {
  const tok = process.env.GITHUB_TOKEN, repo = process.env.GITHUB_REPOSITORY; if (!tok || !repo) return 'no token';
  try { const r = await fetch(`https://api.github.com/repos/${repo}/issues`, { method: 'POST', headers: { authorization: 'Bearer ' + tok, accept: 'application/vnd.github+json', 'user-agent': 'cryptostatements-issuance' }, body: JSON.stringify({ title, body, labels: ['new-report'] }) });
    return r.ok ? (await r.json()).html_url : 'HTTP ' + r.status; } catch (e) { return String(e.message || e); }
}
async function main() {
  let P = { pages: {}, alerts: [] }; if (fs.existsSync(OUT)) { try { P = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { console.error(OUT + ' does not parse; left untouched.'); return; } }
  let changed = false;
  for (const p of PAGES) {
    const old = P.pages[p.id];
    try {
      const r = await fetch(p.url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
      const L = linksOf(p, await r.text()); if (!L.length && !p.feed) throw new Error('no report links found: the page layout may have changed');
      const known = new Map((old && old.links || []).map(x => [x.u, x])), fresh = L.filter(x => !known.has(x.u));
      if (!old || !old.links) { P.pages[p.id] = { label: p.label, series: p.series, url: p.url, read: today, baseline: today, links: L.map(x => ({ ...x, first_seen: null })) }; changed = true; console.log(`${p.id}: baseline, ${L.length} links`); continue; }
      for (const x of fresh) {
        const at = await issue(`New report: ${p.label}`, `A report link appeared on ${p.url} on ${today}:\n\n${x.u}${x.title ? '\n\n' + x.title : ''}\n\nSeries it may update: ${p.series.join(', ')}.\n\nNothing has been read or filed. Each figure is read and approved by the founder before it is filed. Close this issue once it is read.`);
        P.alerts.unshift({ page: p.id, series: p.series, u: x.u, title: x.title || null, seen: today, issue: /^https:/.test(at) ? at : null });
        known.set(x.u, { ...x, first_seen: today }); console.log(`${p.id}: NEW ${x.u} (${at})`);
      }
      old.links = [...known.values()]; if (old.error) { delete old.error; delete old.error_seen; }
      if (fresh.length || old.read !== today) { old.read = today; changed = true; }
      if (!fresh.length) console.log(`${p.id}: ${L.length} links, nothing new`);
    } catch (e) {
      console.log(`${p.id}: not read (${e.message})`);
      if (!old) P.pages[p.id] = { label: p.label, series: p.series, url: p.url, error: e.message, error_seen: today, links: null };
      else if (old.error !== e.message) { old.error = e.message; old.error_seen = today; }
      changed = true;
    }
  }
  P.alerts = P.alerts.slice(0, 300);
  changed = true; /* 'checked' is written every day, so the site can tell a late job from a quiet page */
  if (changed) { P.about = 'Issuer report links seen on the issuers\u2019 own pages; a new link is an alert, never a figure. See tools/reports.mjs.'; P.checked = today; fs.writeFileSync(OUT, JSON.stringify(P, null, 1)); console.log('written ' + OUT); }
}
main().catch(e => { console.error(e); process.exit(0); });
