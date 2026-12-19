/* fresh_probe.mjs — CRYPTO STATEMENTS · one-off test for the freshness changes (r493)
   1. Which firms' feeds answer a server, and what they hold (title, date).
   2. Which issuer report pages and regulator lists answer a server, and the report links they show.
   3. Prints the text of the two newest attestation PDFs (PYUSD and RLUSD, October 2026) for the founder's review.
   Writes nothing, commits nothing; the result is in the run log. Node 20; pdftotext from poppler-utils. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; CryptoStatements/1.0; +https://cryptostatements.ai)', accept: '*/*' };
const FEEDS = {
  wu:       'https://ir.westernunion.com/rss/pressrelease.aspx',
  visa_ir:  'https://investor.visa.com/rss/pressrelease.aspx',
  visa_nr:  'https://usa.visa.com/about-visa/newsroom/press-releases-listing.html',
  ma_ir:    'https://investor.mastercard.com/rss/pressrelease.aspx',
  ma_nr:    'https://www.mastercard.com/news/press/rss',
  pypl_ir:  'https://investor.pypl.com/rss/pressrelease.aspx',
  pypl_nr:  'https://newsroom.paypal-corp.com/news?pagetemplate=rss',
  mgi_1:    'https://corporate.moneygram.com/feed/',
  mgi_2:    'https://www.moneygram.com/feed',
  circle_b: 'https://www.circle.com/blog/rss.xml',
  circle_p: 'https://www.circle.com/pressroom/rss.xml',
  paxos_1:  'https://www.paxos.com/feed',
  paxos_2:  'https://www.paxos.com/blog/rss.xml',
  tether_1: 'https://tether.io/feed/',
  tether_2: 'https://tether.io/news/feed/',
  ripple_1: 'https://ripple.com/insights/feed/',
  ripple_2: 'https://ripple.com/feed/'
};
const PAGES = {
  pyusd:   'https://paxos.com/pyusd-transparency',
  usdg:    'https://paxos.com/usdg-transparency',
  rlusd:   'https://ripple.com/products/stablecoin/transparency/',
  tether:  'https://tether.to/en/transparency/',
  circle:  'https://www.circle.com/transparency',
  jltxx:   'https://am.jpmorgan.com/us/en/asset-management/adv/products/jpmorgan-onchain-liquidity-token-money-market-fund-token-class-46655r119.md',
  hkma:    'https://www.hkma.gov.hk/eng/regulatory-resources/registers/register-of-licensed-stablecoin-issuers/',
  cbuae:   'https://centralbank.ae/media/ffco0wgo/cb-register-oct-2026.pdf',
  nydfs:   'https://www.dfs.ny.gov/virtual_currency_businesses'
};
const PDFS = {
  pyusd_oct: 'https://framerusercontent.com/assets/VfwLRk3Dn3DTGvutNQ1mgD2e3ms.pdf',
  rlusd_oct: 'https://cdn.sanity.io/files/ior4a5y3/production/cde668014d46ea16250f8eda81d4785b87f31105.pdf/RLUSD_Attestation_Report_-_October_2026%20Final.pdf'
};
async function get(url) {
  try { const r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(25000) });
    const b = Buffer.from(await r.arrayBuffer()); return { status: r.status, type: r.headers.get('content-type') || '', final: r.url, b }; }
  catch (e) { return { status: 0, type: '', final: url, b: Buffer.alloc(0), err: String(e.message || e) }; }
}
const ONLY = process.env.ONLY || '';
if (!ONLY) { console.log('=== FEEDS ===');
for (const [k, u] of Object.entries(FEEDS)) {
  const r = await get(u); const t = r.b.toString('utf8');
  const items = [...t.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)].slice(0, 6).map(m => {
    const ti = (m[0].match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || ''; const d = (m[0].match(/<(pubDate|updated|published)>([^<]+)</) || [])[2] || '';
    return '   · ' + d.trim().slice(0, 31) + ' | ' + ti.replace(/<!\[CDATA\[|\]\]>/g, '').trim().slice(0, 110); });
  console.log(`${k} ${r.status} ${r.type.slice(0, 30)} ${r.b.length}b items=${(t.match(/<(item|entry)[\s>]/g) || []).length} ${r.err || ''} ${r.final !== u ? '→ ' + r.final : ''}`);
  items.forEach(x => console.log(x));
}
}
console.log('=== PAGES ===');
for (const [k, u] of Object.entries(PAGES)) {
  const r = await get(u); let t = r.b.toString('utf8');
  if (/pdf/.test(r.type)) { fs.writeFileSync('/tmp/p.pdf', r.b); try { t = execFileSync('pdftotext', ['-layout', '/tmp/p.pdf', '-'], { maxBuffer: 1e8 }).toString(); } catch (e) { t = 'pdftotext failed'; } }
  const links = [...new Set([...t.matchAll(/https?:\/\/[^"'\s)<>]+\.pdf[^"'\s)<>]*/g)].map(m => m[0]))].slice(0, 8);
  console.log(`${k} ${r.status} ${r.type.slice(0, 30)} ${r.b.length}b ${r.err || ''} pdf-links=${links.length}`);
  links.forEach(l => console.log('   ' + l));
  if (k === 'hkma' || k === 'nydfs') { const txt = t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
    const i = k === 'hkma' ? Math.max(0, txt.search(/Anchorpoint|Name of licensee|Licensee name/i) - 600) : txt.search(/stablecoin|Regulated Entities/i); console.log('   TEXT: ' + txt.slice(Math.max(0, i), i + (k === 'hkma' ? 2500 : 1500))); }
  if (k === 'cbuae' && r.status === 200) { const hits = [...t.matchAll(/payment token|token issuer|stablecoin|AE Coin|Universal|RAKBank|Zand/gi)].map(m => m.index); console.log('   CBUAE hits ' + hits.length); let last = -5000; for (const h of hits) { if (h - last < 2500) continue; last = h; console.log('   >>> ' + t.slice(Math.max(0, h - 600), h + 1900)); } }
  if (k === 'jltxx') { const i = t.search(/Fund Assets/); console.log('   TEXT: ' + t.slice(i, i + 400).replace(/\s+/g, ' ')); }
}
console.log('=== PDFS ===');
for (const [k, u] of Object.entries(PDFS)) {
  const r = await get(u); console.log(`${k} ${r.status} ${r.type} ${r.b.length}b ${r.err || ''}`);
  if (r.status !== 200) continue; fs.writeFileSync('/tmp/a.pdf', r.b);
  try { console.log(execFileSync('pdftotext', ['-layout', '/tmp/a.pdf', '-'], { maxBuffer: 1e8 }).toString().replace(/\n{3,}/g, '\n\n').replace(/^[\s\S]*?(?=Summary|CRITERIA)/, '').slice(0, 16000)); } catch (e) { console.log('pdftotext failed ' + e.message); }
}
