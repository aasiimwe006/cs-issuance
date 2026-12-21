/* leverage.mjs — CRYPTO STATEMENTS · perpetual-futures open interest by venue (r301, lev-v1)

   Market context for the Market Structure leverage pillar, kept apart from the record. Run daily by the
   workflow. Reads each venue's own public market-data API, one instrument at a time, and stores open interest
   in coins (and in US dollars where the venue gives it), one row per UTC day, keyed by venue and instrument:

     OKX      BTC-USDT-SWAP, BTC-USD-SWAP, ETH-USDT-SWAP, ETH-USD-SWAP
              /api/v5/rubik/stat/contracts/open-interest-history (period 1D, up to 100 days), falling back to
              /api/v5/public/open-interest for today's reading if the history call fails
     Binance  BTCUSDT, ETHUSDT (USD-M perpetuals)
              /futures/data/openInterestHist (period 1d, 30 days)
     Deribit  BTC-PERPETUAL, ETH-PERPETUAL (inverse perpetuals; r489, founder 18 Dec 2026)
              /api/v2/public/get_book_summary_by_instrument: open interest in US dollars as the venue gives it;
              coins = dollars ÷ the venue's own mark price. No public history: one reading per run.
     Hyperliquid  BTC, ETH perpetuals (r489)
              POST /info {type: metaAndAssetCtxs}: open interest in coins as the venue gives it; dollars = coins ×
              the venue's own mark price. No public history: one reading per run.
   A venue read once per run (Deribit, Hyperliquid) is stored under the UTC day whose close the reading is nearest
   (the run at about 05:40 UTC reads near the end of the day before), with the exact read time as a fourth field,
   so the site can say how far the reading sits from that close. From r490 the job also runs every four hours
   (derivs.yml, founder 18 Dec 2026): a run between 00:00 and 08:00 UTC writes the day's row as before; every run
   writes 'now', the latest reading of each venue that gives a current figure (OKX, Deribit, Hyperliquid), with
   its read time, so the site can show a reading hours old instead of a day old. Rows are never rewritten.

   OKX's daily bars open at 16:00 UTC (00:00 Hong Kong); each is stored under the UTC date of its own timestamp,
   as the venue gives it. Binance's daily point is open interest at 00:00 UTC, the end of the day before: it is
   stored under that day (r489, founder 18 Dec 2026; tested on leverage.json, every Binance row priced within
   0.07% of the close of the day before its timestamp). Rows held under the timestamp's own date are moved back
   one day once, and the venue is marked dated:'end-of-day'.
   A venue's figures cover that venue only, and each is named on the site. A venue that refuses the runner
   (Binance has answered GitHub's runners with HTTP 451) is logged as not read: no other route is tried, no
   proxy, no disguise. Rows already held are kept and not overwritten; a day missing stays missing. No
   dependencies (Node 20). LEV_NOW: tests only. */
import fs from 'node:fs';
const OUT = 'leverage.json', KEEP = 1100, NOW = process.env.LEV_NOW ? Date.parse(process.env.LEV_NOW) : Date.now();
const iso = t => new Date(t).toISOString().slice(0, 10), today = iso(NOW), nearClose = new Date(NOW).getUTCHours() < 8;
const OKX = [['BTC', 'BTC-USDT-SWAP'], ['BTC', 'BTC-USD-SWAP'], ['ETH', 'ETH-USDT-SWAP'], ['ETH', 'ETH-USD-SWAP']];
const BIN = [['BTC', 'BTCUSDT'], ['ETH', 'ETHUSDT']];
async function get(url) { const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/json', 'user-agent': 'cryptostatements-issuance (GitHub Actions; daily public-data copy)' } });
  if (!r.ok) throw new Error(new URL(url).host + ' HTTP ' + r.status); return r.json(); }
async function okxNow(inst) { const j = await get('https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=' + inst);
  const d = j && j.data && j.data[0]; if (!d) throw new Error('OKX ' + inst + ': no data'); return [today, +d.oiCcy, d.oiUsd != null ? Math.round(+d.oiUsd) : null, new Date(NOW).toISOString()]; }
async function okx(inst) {
  try { const j = await get('https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=' + inst + '&period=1D&limit=100');
    if (j.code !== '0' || !Array.isArray(j.data) || !j.data.length) throw new Error('code ' + j.code + ' ' + (j.msg || 'no data'));
    return j.data.map(r => [iso(+r[0]), +r[2], r[3] != null ? Math.round(+r[3]) : null]).filter(r => r[0] < today && isFinite(r[1])); }
  catch (e) { console.error('OKX history', inst, e.message, '— reading today\'s figure instead');
    const j = await get('https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=' + inst);
    const d = j && j.data && j.data[0]; if (!d) throw new Error('OKX ' + inst + ': no data');
    return [[today, +d.oiCcy, d.oiUsd != null ? Math.round(+d.oiUsd) : null]]; }
}
async function deribit(inst) {
  const j = await get('https://www.deribit.com/api/v2/public/get_book_summary_by_instrument?instrument_name=' + inst);
  const d = j && Array.isArray(j.result) && j.result[0]; if (!d || !(d.open_interest > 0) || !(d.mark_price > 0)) throw new Error('Deribit ' + inst + ': no data');
  const at = new Date(NOW).toISOString(); return [[iso(NOW - 43200000), +(d.open_interest / d.mark_price).toFixed(4), Math.round(d.open_interest), at]]; }
async function hyperliquid(coin) {
  const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', signal: AbortSignal.timeout(30000), headers: { 'content-type': 'application/json', 'user-agent': 'cryptostatements-issuance (GitHub Actions; daily public-data copy)' }, body: JSON.stringify({ type: 'metaAndAssetCtxs' }) });
  if (!r.ok) throw new Error('api.hyperliquid.xyz HTTP ' + r.status); const j = await r.json();
  const i = j && j[0] && Array.isArray(j[0].universe) ? j[0].universe.findIndex(u => u.name === coin) : -1, c = i >= 0 && j[1] && j[1][i];
  if (!c || !(+c.openInterest > 0) || !(+c.markPx > 0)) throw new Error('Hyperliquid ' + coin + ': no data');
  const at = new Date(NOW).toISOString(); return [[iso(NOW - 43200000), +(+c.openInterest).toFixed(4), Math.round(+c.openInterest * +c.markPx), at, c.funding != null ? +c.funding : null]]; }
async function binance(sym) {
  const j = await get('https://fapi.binance.com/futures/data/openInterestHist?symbol=' + sym + '&period=1d&limit=30');
  if (!Array.isArray(j)) throw new Error('Binance ' + sym + ': unexpected reply');
  return j.map(r => [iso(+r.timestamp - 86400000), +r.sumOpenInterest, Math.round(+r.sumOpenInterestValue)]).filter(r => r[0] < today && isFinite(r[1]));
}
function merge(held, got) { const have = new Set((held || []).map(r => r[0])), out = (held || []).slice(); let n = 0;
  for (const r of got) if (!have.has(r[0])) { out.push(r); have.add(r[0]); n++; } out.sort((a, b) => a[0].localeCompare(b[0])); return [out.slice(-KEEP), n]; }
async function main() {
  let prev = null; if (fs.existsSync(OUT)) { try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { console.error(OUT + ' does not parse; left untouched.'); return; } }
  const V = (prev && prev.venues) || {}, notRead = []; let ok = 0;
  /* r489 · Binance rows held under the timestamp's date move back one day, once */
  for (const [, i] of BIN) { const v = V['Binance:' + i]; if (v && v.dated !== 'end-of-day') { v.rows = v.rows.map(r => [iso(Date.parse(r[0]) - 86400000), ...r.slice(1)]); v.dated = 'end-of-day'; console.log('Binance:' + i, 'rows moved back one day:', v.rows.length); } }
  const NOWR = (prev && prev.now) || {};
  const run = async (venue, asset, inst, fn) => { const key = venue + ':' + inst; try { let got = await fn(inst);
      if (venue === 'Deribit' || venue === 'Hyperliquid') { const g = got[0]; NOWR[key] = Object.assign({ read: g[3], coins: g[1], usd: g[2] }, g[4] != null ? { funding: g[4] } : {}); got = nearClose ? [g.slice(0, 4)] : []; }
      else if (venue === 'OKX') { try { const g = await okxNow(inst); NOWR[key] = { read: g[3], coins: g[1], usd: g[2] }; } catch (e) { console.error(key, 'current reading failed:', e.message); } }
      const [m, n] = merge(V[key] && V[key].rows, got);
      V[key] = Object.assign({ venue, asset, inst, unit: asset, rows: m }, venue === 'Binance' ? { dated: 'end-of-day' } : {}); ok++; console.log(key, m.length, 'rows,', n, 'new'); }
    catch (e) { console.error(key, 'not read:', e.message); notRead.push({ venue, inst, why: e.message }); } };
  for (const [a, i] of BIN) await run('Binance', a, i, binance);
  for (const [a, i] of [['BTC', 'BTC'], ['ETH', 'ETH']]) await run('Hyperliquid', a, i, hyperliquid);
  /* 21 Dec 2026 (founder, option a): OKX's API Agreement (9.4) and Deribit's terms (2.10) bar publishing their market data.
     Neither is read any more, and what this public file held from them is removed. */
  for (const k of Object.keys(V)) if (/^(OKX|Deribit):/.test(k)) delete V[k];
  for (const k of Object.keys(NOWR)) if (/^(OKX|Deribit):/.test(k)) delete NOWR[k];
  if (!ok) console.error('no venue read; held rows kept, withdrawn venues removed');
  fs.writeFileSync(OUT, JSON.stringify({ about: 'Perpetual-futures open interest by venue and instrument, in coins (and US dollars where the venue gives it), one row per UTC day from each venue\'s own public API. Each venue covers itself only. A venue that refuses the runner is listed under notRead; no other route is tried. Written by tools/leverage.mjs.',
    method: 'lev-v1', updated: new Date(NOW).toISOString(), venues: V, now: NOWR, notRead }) + '\n');
  console.log('leverage.json written:', Object.keys(V).length, 'instruments;', notRead.length, 'not read');
}
main().catch(e => { console.error(e); process.exitCode = 0; });
