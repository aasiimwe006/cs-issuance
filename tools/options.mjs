/* options.mjs — CRYPTO STATEMENTS · bitcoin and ether options open interest by expiry (r490, founder 18 Dec 2026)

   Market context for the Market Structure options row, kept apart from the record. Run daily by the workflow.
   Reads each venue's own public market-data API and stores, per venue and asset, one row per run:
     Deribit  /api/v2/public/get_book_summary_by_currency?currency=BTC|ETH&kind=option
              open interest per option in coins, as the venue gives it; dollars = coins × the instrument's
              underlying price as the venue gives it
     OKX      /api/v5/public/open-interest?instType=OPTION&instFamily=BTC-USD|ETH-USD
              open interest per option in coins (oiCcy) and dollars (oiUsd), as the venue gives them
   Each row: the UTC day whose close the reading is nearest (the run at about 05:40 UTC reads near the end of the
   day before), the read time, calls and puts in coins, dollars, and the expiries: [expiry date, calls, puts,
   dollars]. Expiry dates are read from the instrument names. Deribit and OKX are part of the options market only
   (in January 2026 Deribit held under 39% of bitcoin options open interest by CoinDesk's report; options on US-listed
   ETFs are not read). A venue that refuses the runner is logged as not read; no other route is tried. Rows
   already held for a day are kept and not overwritten. From r490 the job also runs every four hours (derivs.yml):
   a run between 00:00 and 08:00 UTC writes the day's row; every run writes 'now' per venue line, the latest
   reading with its read time. No dependencies (Node 20). OPT_NOW: tests only. */
import fs from 'node:fs';
const OUT = 'options.json', KEEP = 400, NOW = process.env.OPT_NOW ? Date.parse(process.env.OPT_NOW) : Date.now();
const iso = t => new Date(t).toISOString().slice(0, 10), day = iso(NOW - 43200000), nearClose = new Date(NOW).getUTCHours() < 8;
const MON = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };
async function get(url) { const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/json', 'user-agent': 'cryptostatements-issuance (GitHub Actions; daily public-data copy)' } });
  if (!r.ok) throw new Error(new URL(url).host + ' HTTP ' + r.status); return r.json(); }
function sum(list) { const E = {}; let c = 0, p = 0, usd = 0;
  for (const x of list) { if (!(x.coins > 0) || !x.exp) continue; const e = E[x.exp] = E[x.exp] || [x.exp, 0, 0, 0];
    if (x.cp === 'C') { e[1] += x.coins; c += x.coins; } else { e[2] += x.coins; p += x.coins; } e[3] += x.usd || 0; usd += x.usd || 0; }
  const r4 = v => +v.toFixed(4); return { calls: r4(c), puts: r4(p), usd: Math.round(usd), expiries: Object.values(E).sort((a, b) => a[0].localeCompare(b[0])).map(e => [e[0], r4(e[1]), r4(e[2]), Math.round(e[3])]) }; }
async function deribit(cur) { const j = await get('https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=' + cur + '&kind=option');
  if (!j || !Array.isArray(j.result) || !j.result.length) throw new Error('Deribit ' + cur + ': no data');
  return sum(j.result.map(r => { const m = /^[A-Z]+-(\d{1,2})([A-Z]{3})(\d{2})-[\d.d]+-([CP])$/.exec(r.instrument_name || ''); if (!m) return {};
    return { exp: '20' + m[3] + '-' + MON[m[2]] + '-' + m[1].padStart(2, '0'), cp: m[4], coins: +r.open_interest, usd: +r.open_interest * (+r.underlying_price || 0) }; })); }
async function okx(fam) { const j = await get('https://www.okx.com/api/v5/public/open-interest?instType=OPTION&instFamily=' + fam);
  if (!j || j.code !== '0' || !Array.isArray(j.data) || !j.data.length) throw new Error('OKX ' + fam + ': ' + ((j && j.msg) || 'no data'));
  return sum(j.data.map(r => { const m = /^[A-Z]+-[A-Z]+-(\d{2})(\d{2})(\d{2})-[\d.]+-([CP])$/.exec(r.instId || ''); if (!m) return {};
    return { exp: '20' + m[1] + '-' + m[2] + '-' + m[3], cp: m[4], coins: +r.oiCcy, usd: +r.oiUsd || 0 }; })); }
async function main() {
  let prev = null; if (fs.existsSync(OUT)) { try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { console.error(OUT + ' does not parse; left untouched.'); return; } }
  const V = (prev && prev.venues) || {}, notRead = []; let ok = 0; const at = new Date(NOW).toISOString();
  const run = async (venue, asset, fn, arg) => { const key = venue + ':' + asset; try { const s = await fn(arg); const v = V[key] = V[key] || { venue, asset, unit: asset, rows: [] };
      v.now = Object.assign({ read: at }, s);
      if (!nearClose) { console.log(key, 'latest reading kept (not near the close: no daily row)'); ok++; return; }
      if (v.rows.some(r => r.date === day)) { console.log(key, 'already held for', day); ok++; return; }
      v.rows.push(Object.assign({ date: day, read: at }, s)); v.rows.sort((a, b) => a.date.localeCompare(b.date)); v.rows = v.rows.slice(-KEEP); ok++;
      console.log(key, day, 'calls', s.calls, 'puts', s.puts, 'usd', s.usd, s.expiries.length, 'expiries'); }
    catch (e) { console.error(key, 'not read:', e.message); notRead.push({ venue, asset, why: e.message }); } };
  await run('Deribit', 'BTC', deribit, 'BTC'); await run('Deribit', 'ETH', deribit, 'ETH');
  await run('OKX', 'BTC', okx, 'BTC-USD'); await run('OKX', 'ETH', okx, 'ETH-USD');
  if (!ok) { console.error('no venue read; nothing written'); return; }
  fs.writeFileSync(OUT, JSON.stringify({ about: 'Bitcoin and ether options open interest by venue and expiry, in coins and US dollars, one row per UTC day from each venue\'s own public API (Deribit, OKX). Part of the options market only: options on US-listed ETFs and other venues are not read. Context, never a signal. Written by tools/options.mjs.',
    method: 'opt-v1', updated: at, venues: V, notRead }) + '\n');
  console.log('options.json written:', Object.keys(V).length, 'venue lines;', notRead.length, 'not read');
}
main().catch(e => { console.error(e); process.exitCode = 0; });
