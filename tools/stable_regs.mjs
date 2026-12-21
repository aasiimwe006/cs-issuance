/* stable_regs.mjs — CRYPTO STATEMENTS · stablecoin issuer lists, copied whole (r493, founder 19 Dec 2026)

   Freshness change 4. The MiCA form (mica.mjs) applied to three more regulators' own lists:
     hkma   HKMA · Register of Licensees under the Stablecoins Ordinance (Cap. 656): name, licence number,
            effective date, and the page's "Last revision date".
     cbuae  CBUAE · CB Register, section "Payment Token Services": every licence number in the section, by
            sub-heading, with the institution's name as far as the PDF's two-column layout lets it be read
            (a name that cannot be read cleanly is left empty, never guessed). The CBUAE's web pages refuse
            automated reads, so the link to the newest monthly register is supplied by hand in
            stable_regs_hand.json; the PDF itself is read here.
     nydfs  NYDFS · the Greenlist on its Virtual Currency page: the coins marked approved for issuance in
            New York. NYDFS publishes no separate register of stablecoin issuers, and says so nowhere else.
   Each list keeps the date read, the SHA-256 of what was read, and its entries. When the entries change, the
   added and removed ones are logged in 'changes' with the day seen. A list that cannot be read keeps its last
   copy and records the error; nothing is inferred. Runs in the daily workflow; a list's copy changes only when the list
   changed, and 'checked' records each day's run. Node 20; pdftotext (poppler-utils) for the CBUAE PDF. */
import fs from 'node:fs'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process';
const OUT = 'stable_regs.json', HAND = 'stable_regs_hand.json', today = new Date().toISOString().slice(0, 10);
const UA = { 'user-agent': 'cryptostatements-issuance (GitHub Actions; daily public-register copy)', accept: '*/*' };
const URLS = { hkma: 'https://www.hkma.gov.hk/eng/regulatory-resources/registers/register-of-licensed-stablecoin-issuers/',
               nydfs: 'https://www.dfs.ny.gov/virtual_currency_businesses' };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const txt = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/(td|th|li|p|tr|div|h\d)>/gi, ' | ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, '’').replace(/&#038;/g, '&').replace(/[ \t]+/g, ' ').replace(/(\s*\|\s*)+/g, ' | ');
async function get(url) { const r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); }

function hkma(b) {
  const t = txt(b.toString('utf8')).replace(/\s*\|\s*/g, ' '), E = [];
  const s = t.slice(Math.max(0, t.search(/Effective Date \(dd\/mm\/yyyy\)/i) + 27));
  for (const m of s.matchAll(/([A-Z][A-Za-z&’'().,\- ]{3,160}?)\s+Address:\s*(.+?)\s+(\S+@\S+)\s+(FRS\d+)\s+(\d\d)\/(\d\d)\/(\d{4})/g))
    E.push({ name: m[1].trim(), licence: m[4], effective: `${m[7]}-${m[6]}-${m[5]}`, address: m[2].trim() });
  const rev = (t.match(/Last revision date\s*:\s*([0-9]{1,2} [A-Z][a-z]+ \d{4})/) || [])[1] || null;
  if (!E.length) throw new Error('no licensee rows found: the page layout may have changed');
  return { entries: E, revised: rev, key: x => x.licence };
}
const PARSER = '2026-12-21'; /* raise when a list's reader changes */
function cbuae(b) {
  fs.writeFileSync('/tmp/cbuae.pdf', b); const t = execFileSync('pdftotext', ['-layout', '/tmp/cbuae.pdf', '-'], { maxBuffer: 1e8 }).toString();
  const asOf = (t.match(/as of\s+([A-Z][a-z]+ \d{4})/i) || [])[1] || null, i = t.search(/Payment Token Services/);
  if (i < 0) throw new Error('no Payment Token Services section found');
  const AR = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF\u200E\u200F\u202A-\u202E]+/g, L = t.slice(i).split('\n').map(x => x.replace(AR, ' ')), E = [], ids = [], heads = [];
  // pass 1: sub-headings and the lines holding a licence number
  for (let k = 0; k < L.length; k++) {
    const id = L[k].match(/\b(\d{2}\.\d{2}\.\d{2}\.\d{3}\.\d{4}\.\d{2})\b/);
    if (id) { ids.push({ k, licence: id[1] }); continue; }
    const h = L[k].trim().match(/^((?:Dirham |Foreign )?Payment Token (?!Services)[A-Z][A-Za-z ,]*?)(?:\s{2,}.*)?$/);
    if (h) heads.push({ k, head: h[1].trim() });
  }
  // pass 2: each left-column text line goes to the nearest licence line (a tie goes to the one below, where a tall row starts)
  const SKIP = /^(No|Institution|Name|License|Licence|Type|Category|Page|CBUAE|Classification|National|Foreign|Company|Abu|Dhabi|Dubai|Sharjah|Head|office|\d+\.?)$/;
  const names = ids.map(() => []);
  for (let j = 0; j < L.length; j++) {
    let p = L[j].slice(0, 40).replace(/^\s+/, '').replace(/^\d+\.?\s+/, '').replace(/\s{2,}.*$/, '').trim();
    if (!p || SKIP.test(p) || /\d{2}\.\d{2}\.\d{2}\./.test(p) || /Payment Token|Page \d|Classification/.test(p)) continue;
    let best = -1, bd = 1e9; ids.forEach((x, n) => { const d = Math.abs(x.k - j) - (x.k > j ? 0.5 : 0); if (d < bd) { bd = d; best = n; } });
    if (best >= 0 && bd <= 4 && !heads.some(h => (h.k > Math.min(j, ids[best].k) && h.k < Math.max(j, ids[best].k)))) names[best].push(p);
  }
  ids.forEach((x, n) => { const h = heads.filter(y => y.k < x.k).pop(); E.push({ section: h ? h.head : null, licence: x.licence, name: names[n].join(' ').replace(/(^|\s)[.\-–]+(?=\s|$)/g, ' ').replace(/(^|\s)[A-Z][a-z]?(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() || null }); /* 21 Dec 2026: a lone one- or two-letter word ("N", "Co") is spill from the PDF's next column, as in "T AEDC Stable Coin Na Network And Co Distribution"; dotted forms (L.L.C, S.P.C) are kept */ });
  if (!E.length) throw new Error('no licence numbers found in the Payment Token Services section');
  return { entries: E, as_of: asOf, key: x => (x.section || '') + '|' + x.licence };
}
function nydfs(b) {
  const t = txt(b.toString('utf8')), i = t.search(/\|\s*Coin\s*\|\s*Symbol\s*\|/i); if (i < 0) throw new Error('no Greenlist table (Coin, Symbol) found');
  const s = t.slice(i, i + 6000), end = s.search(/Back to Top/), body = end > 0 ? s.slice(0, end) : s, E = [];
  if (process.env.REGS_DEBUG) console.log('NYDFS TEXT: ' + body.slice(0, 3000));
  for (const m of body.matchAll(/\|\s*([^|*]{2,60}?)\s*(\*{0,3})\s*\|\s*\(?([A-Z0-9₮]{2,10})\)?\s*(\*{0,3})\s*(?=\|)/g)) if (!/^Coin$/i.test(m[1])) E.push({ name: m[1].trim(), symbol: m[3], marked: !!(m[2] || m[4]) });
  const note = (body.match(/\|\s*(\*[^|]{10,400})/) || [])[1] || null;
  if (!E.length) throw new Error('no coins found in the Greenlist table');
  return { entries: E, note: note && note.trim(), key: x => x.symbol + (x.marked ? '*' : '') };
}
async function main() {
  let P = { lists: {}, changes: [] }; if (fs.existsSync(OUT)) { try { P = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { console.error(OUT + ' does not parse; left untouched.'); return; } }
  const hand = fs.existsSync(HAND) ? JSON.parse(fs.readFileSync(HAND, 'utf8')) : {};
  const jobs = { hkma: [URLS.hkma, hkma], cbuae: [hand.cbuae_url, cbuae], nydfs: [URLS.nydfs, nydfs] };
  let changed = false;
  for (const [k, [url, fn]] of Object.entries(jobs)) {
    const old = P.lists[k] || null;
    if (!url) { console.log(k + ': no link'); continue; }
    try {
      const b = await get(url), h = sha(b);
      /* 21 Dec 2026: a list is parsed again when the reader changes (PARSER), not only when the file changes; otherwise a fix such as the CBUAE name clean-up waits for next month's register */
      if (old && old.sha256 === h && old.url === url && !old.error && old.parser === PARSER) { old.read = today; console.log(k + ': unchanged'); continue; }
      const r = fn(b), key = r.key, E = r.entries; delete r.key;
      const before = new Map((old && old.entries || []).map(x => [key(x), x])), now = new Map(E.map(x => [key(x), x]));
      const added = [...now.keys()].filter(x => !before.has(x)), removed = [...before.keys()].filter(x => !now.has(x));
      if (old && old.entries && (added.length || removed.length)) P.changes.unshift({ list: k, seen: today, added: added.map(x => now.get(x)), removed: removed.map(x => before.get(x)) });
      P.lists[k] = { url, read: today, sha256: h, bytes: b.length, parser: PARSER, ...r };
      console.log(`${k}: ${E.length} entries${old ? `, +${added.length} −${removed.length}` : ' (first copy)'}`); changed = true;
    } catch (e) {
      console.log(`${k}: not read (${e.message}); last copy kept`);
      if (old) { if (old.error !== e.message) { old.error = e.message; old.error_seen = today; changed = true; } }
      else { P.lists[k] = { url, error: e.message, error_seen: today }; changed = true; }
    }
  }
  P.changes = P.changes.slice(0, 200);
  /* 'checked' is the day of the last run, written every day so the site can tell a late job from an unchanged list */
  P.about = 'Stablecoin issuer lists copied from the regulators\u2019 own pages (HKMA, CBUAE, NYDFS). See tools/stable_regs.mjs.'; P.checked = today;
  fs.writeFileSync(OUT, JSON.stringify(P, null, 1)); console.log((changed ? 'written ' : 'checked, no list changed; written ') + OUT);
}
main().catch(e => { console.error(e); process.exit(0); });
