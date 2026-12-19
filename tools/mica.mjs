/* mica.mjs — CRYPTO STATEMENTS · ESMA's interim MiCA register, copied whole (r491, founder 19 Dec 2026)

   Theme coverage plan, phase 1, step 1. ESMA publishes the interim register as CSV files, updated about weekly,
   compiled from the national competent authorities. This job downloads them from ESMA's own site and keeps:
     CASPS  crypto-asset service providers: entity, LEI, home state, authority, authorisation and withdrawal
            dates, services, the states passported to, last update
     EMTWP  issuers of e-money tokens and their white papers: issuer, LEI, home state, authority, dates,
            kind of institution, white paper link and date, ESMA's comment (often the token's name)
     ARTZZ  issuers of asset-referenced tokens (same fields)
     NCASP  entities named as non-compliant: entity, state, authority, reason, decision date
     OTHER  white papers for other crypto-assets: counted only
   Each file is stored with its HTTP Last-Modified, SHA-256 and row count. When a file changes, the entries added
   and removed (by LEI or, without one, by name and home state) are logged in 'changes' with the day seen.
   Nothing is inferred: fields are copied as ESMA prints them, dates turned from dd/mm/yyyy to yyyy-mm-dd.
   It runs in the daily workflow; it writes only when a file has changed. No dependencies (Node 20). */
import fs from 'node:fs'; import crypto from 'node:crypto';
const OUT = 'mica.json', BASE = 'https://www.esma.europa.eu/sites/default/files/2024-12/', FILES = ['CASPS', 'EMTWP', 'ARTZZ', 'NCASP', 'OTHER'];
const UA = 'cryptostatements-issuance (GitHub Actions; daily public-register copy)', NOW = process.env.MICA_NOW ? Date.parse(process.env.MICA_NOW) : Date.now(), today = new Date(NOW).toISOString().slice(0, 10);
function csv(t) { t = t.replace(/^\uFEFF/, ''); const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; } else f += c; }
  if (f !== '' || row.length) { row.push(f); if (row.some(x => x.trim() !== '')) rows.push(row); }
  const h = (rows.shift() || []).map(x => x.trim()); return rows.map(r => Object.fromEntries(h.filter(Boolean).map((k, j) => [k, (r[j] || '').trim()]))); }
const d = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || '').trim()); return m ? m[3] + '-' + m[2] + '-' + m[1] : (String(s || '').trim() || null); };
const clean = s => String(s || '').replace(/\s+/g, ' ').trim() || null;
const MAP = {
  CASPS: r => ({ entity: clean(r.ae_lei_name), lei: clean(r.ae_lei), state: clean(r.ae_homeMemberState), authority: clean(r.ae_competentAuthority), name: clean(r.ae_commercial_name), website: clean(r.ae_website),
    authorised: d(r.ac_authorisationNotificationDate), withdrawn: d(r.ac_authorisationEndDate), services: clean(r.ac_serviceCode), passported: clean(r.ac_serviceCode_cou), comments: clean(r.ac_comments), updated: d(r.ac_lastupdate) }),
  EMTWP: r => ({ entity: clean(r.ae_lei_name), lei: clean(r.ae_lei), state: clean(r.ae_homeMemberState), authority: clean(r.ae_competentAuthority), name: clean(r.ae_commercial_name), website: clean(r.ae_website),
    authorised: d(r.ac_authorisationNotificationDate), withdrawn: d(r.ac_authorisationEndDate), institution: clean(r.ae_authorisation_other_emt), white_paper: clean(r.wp_url), white_paper_date: d(r.wp_authorisationNotificationDate), comments: clean(r.wp_comments), updated: d(r.wp_lastupdate) }),
  ARTZZ: r => ({ entity: clean(r.ae_lei_name), lei: clean(r.ae_lei), state: clean(r.ae_homeMemberState), authority: clean(r.ae_competentAuthority), name: clean(r.ae_commercial_name), website: clean(r.ae_website),
    authorised: d(r.ac_authorisationNotificationDate), withdrawn: d(r.ac_authorisationEndDate), credit_institution: clean(r.ae_credit_institution), white_paper: clean(r.wp_url), white_paper_date: d(r.wp_authorisationNotificationDate), comments: clean(r.wp_comments), updated: d(r.wp_lastupdate) }),
  NCASP: r => ({ entity: clean(r.ae_lei_name), lei: clean(r.ae_lei), state: clean(r.ae_homeMemberState), authority: clean(r.ae_competentAuthority), name: clean(r.ae_commercial_name), website: clean(r.ae_website),
    reason: clean(r.ae_reason), decided: d(r.ae_decision_date), updated: d(r.ae_lastupdate) })
};
const key = x => x.lei || ((x.entity || '') + '|' + (x.state || ''));
async function main() {
  let prev = null; if (fs.existsSync(OUT)) { try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { console.error(OUT + ' does not parse; left untouched.'); return; } }
  const P = prev || { files: {}, lists: {}, changes: [] }, files = Object.assign({}, P.files), lists = Object.assign({}, P.lists), changes = (P.changes || []).slice(); let changed = false;
  for (const f of FILES) { const url = BASE + f + '.csv';
    try { const r = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': UA } }); if (!r.ok) throw new Error('HTTP ' + r.status);
      const t = await r.text(), sha = crypto.createHash('sha256').update(t).digest('hex'), lm = r.headers.get('last-modified');
      if (files[f] && files[f].sha256 === sha) { console.log(f, 'unchanged', lm); continue; }
      const rows = csv(t); files[f] = { url, last_modified: lm, sha256: sha, bytes: t.length, rows: rows.length, read: new Date(NOW).toISOString() }; changed = true;
      if (MAP[f]) { const L = rows.map(MAP[f]).filter(x => x.entity || x.lei);
        /* one entry per row as ESMA lists it; an issuer with several white papers keeps several rows */
        const before = new Set((lists[f] || []).map(key)), after = new Set(L.map(key));
        if (lists[f]) { const add = [...after].filter(k => !before.has(k)), rem = [...before].filter(k => !after.has(k));
          if (add.length || rem.length) changes.push({ seen: today, file: f, last_modified: lm, added: add.map(k => { const x = L.find(y => key(y) === k); return { entity: x.entity, lei: x.lei, state: x.state }; }),
            removed: rem.map(k => { const x = lists[f].find(y => key(y) === k); return { entity: x.entity, lei: x.lei, state: x.state }; }) }); }
        lists[f] = L; }
      console.log(f, rows.length, 'rows', lm); }
    catch (e) { console.error(f, 'not read:', e.message); } }
  if (!changed) { console.log('no file changed; nothing written'); return; }
  fs.writeFileSync(OUT, JSON.stringify({ about: 'ESMA\'s interim MiCA register (crypto-asset service providers, e-money token and asset-referenced token issuers, non-compliant entities), copied from ESMA\'s own CSV files as printed. ESMA updates it about weekly from the national competent authorities, so a national register can be newer. Written by tools/mica.mjs.',
    source: 'https://www.esma.europa.eu/esmas-activities/digital-finance-and-innovation/markets-crypto-assets-regulation-mica', method: 'mica-v1', updated: new Date(NOW).toISOString(), files, lists, changes: changes.slice(-200) }) + '\n');
  console.log('mica.json written');
}
main().catch(e => { console.error(e); process.exitCode = 0; });
