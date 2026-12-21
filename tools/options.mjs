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
/* 21 Dec 2026 (founder, option a): options came from Deribit and OKX only. Deribit's terms (2.10) make market data for personal
   use only and bar publishing it without written approval; OKX's API Agreement (9.4) bars publishing or displaying its market
   data, public endpoints included. Nothing is read; options.json says so and holds no figures. */
fs.writeFileSync('options.json', JSON.stringify({ about: 'Options open interest: withdrawn on 21 Dec 2026. The figures came from Deribit and OKX, whose terms bar publishing their market data. No figures are held until a source whose terms allow publishing is approved.', method: 'withdrawn', updated: new Date().toISOString(), venues: {}, notRead: [{ venue: 'Deribit', why: 'terms (clause 2.10): market data for personal use only' }, { venue: 'OKX', why: 'API Agreement (clause 9.4): no publishing or display of market data' }] }) + '\n');
console.log('options.json: withdrawn');
