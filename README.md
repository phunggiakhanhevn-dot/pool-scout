# Pool Scout

**An autonomous Solana agent that shows its work.** Every 30 minutes it screens brand-new pools, investigates the survivors with CoinGecko onchain data and the Solana chain itself, and publishes a short memo. **Every number in a memo is a citation** to the API response or Solana account it came from, and an auditor re-derives each one before anything is published. Later the agent re-reads price and liquidity to score its own calls.

Built for the **Long Tail: AI Agents with CoinGecko Data** hackathon (Superteam Earn × CoinGecko), by VN Data Tools. MIT licensed.

> **Live app:** https://pool-scout.surge.sh · **Demo video (under 3 min):** https://pool-scout.surge.sh/demo.mp4
> **Agent API (key stays server-side):** https://pool-scout-api.vndatatools.workers.dev
> Data by [CoinGecko API](https://www.coingecko.com/en/api).

![Feed](screenshots/01-feed.png)
![Memo with source](screenshots/02-memo.png)
![Audit and tamper test](screenshots/03-audit.png)

## What the agent does

```
perceive  ->  screen  ->  investigate  ->  write  ->  audit  ->  publish  ->  follow up
megafilter    liquidity,   token info,      rules +     re-derive    KV store    price and
(new Solana   volume,      top holders,     claims      every claim  + feed      liquidity at
pools <72h)   trades       hourly candles,  (no free    from stored              6h and 24h
                           on-chain mint    numbers)    evidence                 -> track record
```

1. **Perceive.** CoinGecko `onchain/pools/megafilter` lists Solana pools created in the last 72 hours, biggest 24h volume first.
2. **Screen.** Cheap rules drop obvious junk (liquidity under $15K, volume under $10K, fewer than 40 trades) and tokens already covered. The log records how many were rejected and why.
3. **Investigate.** For up to 5 new tokens per run, the agent calls its tools: CoinGecko token info (holders, trust score, honeypot flag), top holders, hourly candles, and **the Solana mint account over RPC** (mint authority, freeze authority, Token-2022 extensions, transfer fee). It cross-checks CoinGecko's authority flags against the chain.
4. **Write.** A rule engine turns the evidence into findings (red, yellow, green). Free text may not contain digits: every number is created by a *claim* that stores which evidence and field it reads.
5. **Audit.** Before publishing, the auditor re-derives each claim from the stored evidence and also scans the free text for stray numbers. If anything fails, the memo is **blocked** and shows up in the agent log instead of the feed. You can re-run the audit in your own browser on any memo, and try a "tamper test" that changes one source value and watches the audit fail.
6. **Follow up.** Six and 24 hours later the agent re-reads each token (`tokens/multi`) and records the price and liquidity change. The track-record table shows, per verdict, how many calls were scored at 6 h and 24 h and how many collapsed (price or liquidity down 80% or more), so wrong calls are visible too.

There is deliberately **no LLM** in the loop: the memo is rule-based, so it cannot invent a number. That is the point of this entry.

## How CoinGecko API is used

CoinGecko data drives everything. Every endpoint below is called by `src/agent.mjs` (Analyst plan key, server-side only):

| Endpoint | Used for |
|---|---|
| `/onchain/pools/megafilter` (Analyst) | Finding new Solana pools, filtered by age and liquidity |
| `/onchain/networks/solana/tokens/{mint}/info` | Holder count and concentration, trust score, honeypot flag, socials, authority flags |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | Biggest single holder |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | 24h price path and drawdown |
| `/onchain/networks/solana/tokens/{mint}/pools` | Deepest pool when you check an arbitrary token |
| `/onchain/networks/solana/tokens/multi/{mints}` | Follow-up price and liquidity for the track record |

The memo UI shows the raw response fragment behind every number, and CoinGecko is credited wherever data is shown.

## How Solana is used

The agent reads the token's **mint account directly with `getAccountInfo` (jsonParsed)**: mint authority, freeze authority, supply, Token-2022 extensions (permanent delegate, transfer hook, non-transferable, pausable, transfer fee). Those on-chain facts are checked independently of CoinGecko, and any disagreement is flagged. The agent is read-only: no wallet, no signing, no funds.

## Run it yourself

```bash
git clone https://github.com/phunggiakhanhevn-dot/pool-scout && cd pool-scout
cp .env.example .env        # add your CoinGecko key (an Analyst or Pro key is needed for megafilter)
npm test                    # grounding + audit tests, no network
node cli.mjs memo EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm   # memo for any token
node cli.mjs scan           # one autonomous cycle, saved in ./data
npm start                   # UI + API + 30-minute scan loop on http://127.0.0.1:8797
```

Node 18+ and no dependencies. Deploying your own copy to Cloudflare Workers (free plan, cron every 30 minutes, KV for state): see `deploy/wrangler.toml`, set `COINGECKO_API_KEY` with `wrangler secret put`.

## Safety and honesty

- The CoinGecko key lives only in `.env` (gitignored) and as a Worker secret. The browser talks to the Worker, which exposes read-only endpoints (`/api/feed`, `/api/memo/{mint}`, `/api/live?mint=`, `/api/log`), rate-limits live checks and only allows the hackathon site as an origin.
- A memo is a screen of public data at one moment, not financial advice. CLEAR means "no red flags in these checks".
- The track record is real and small at first. Nothing is back-filled, and no memo is edited after it is published.
- The first scan (4 memos) ran while the Solana RPC fallback was still being tuned, so those memos say the on-chain mint account "could not be read right now" instead of showing authorities. Every later memo includes the on-chain read. They are left as published.
- The UI is responsive (checked at 390 px wide): the memo sheet, evidence boxes and track-record table all work on a phone.

## Built during the hackathon

Everything in this repository was written from 3 December 2026. It shares no code with VND Wallet Lens (our entry in the Consumer Apps track) beyond a few lines of public Solana RPC fallback logic in `src/rpc.mjs`.

## Layout

```
src/grounding.mjs   evidence, claims, formatters, the auditor
src/agent.mjs       tools, screening, rules, memo builder, scan loop, track record
src/rpc.mjs         read-only Solana RPC with fallbacks
deploy/worker.mjs   Cloudflare Worker: cron scan + read API
server.mjs, cli.mjs local runner and CLI
web/                static UI (also runs the audit in the browser)
test/               unit tests
```
