# Builds vo.json (+ tmp/capfix.json for on-screen captions) from the live numbers captured in cap/data.json.
# Every figure in the narration is read from that file; asserts stop the build if a claim isn't in the captured data.
import json, re
d = json.load(open('cap/data.json'))
ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split()
def w(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + ('-' + ONES[n % 10] if n % 10 else '')
    if n < 1000: return ONES[n // 100] + ' hundred' + (' ' + w(n % 100) if n % 100 else '')
    return w(n // 1000) + ' thousand' + (' ' + w(n % 1000) if n % 1000 else '')
fix = []
def num(n, cap=None):
    s = w(n); fix.append((s, str(cap if cap is not None else n))); return s
cl = {c[1]: c[0] for c in d['avoidMemo']['claims']}
for need in ['$191.5K', '6.5 h', '72.2%', '38.1%']: assert need in cl, need
av = d['stats']['AVOID']; ca = d['stats']['CAUTION']
assert av['scored6h'] == d['avoidScored6'] and av['collapsed6h'] == d['avoidCollapsed6']
out = d['avoidMemo']['out']['h6']; assert out['collapsed'] and out['liqChg'] == -100
lr = d['lastRun']; rej = sum(lr['rejected'].values())
s6, a6, ac6 = d['scored6'], d['avoidScored6'], d['avoidCollapsed6']
cs6 = sum(d['stats'][v]['scored6h'] for v in d['stats']); cc6 = sum(d['stats'][v]['collapsed6h'] for v in d['stats'])
assert cs6 == s6 and cc6 == d['collapsed6']
hook = (f"This agent has followed up on {num(s6)} brand-new Solana tokens. Within six hours, {num(cc6)} had collapsed. "
        f"It had marked {num(ac6)} of those {w(cc6)} as AVOID. And every number in its memos links back to the data it came from.")
PH = {'already covered': 'already covered', 'thin liquidity': 'with thin liquidity', 'too few trades': 'with too few trades'}
rejtxt = ', '.join(f"{num(v)} {PH.get(k, k)}" for k, v in sorted(lr['rejected'].items(), key=lambda x: -x[1]))
segs = [
 dict(id='hook', text=hook),
 dict(id='title', text="This is Pool Scout. An autonomous agent for brand-new Solana pools, built on CoinGecko data."),
 dict(id='loop', text="Every thirty minutes, a Cloudflare cron job wakes the agent. It asks CoinGecko for Solana pools created in the last seventy-two hours, and simple rules drop the junk. For the survivors, it pulls token info, holders and candles from CoinGecko, and reads the mint account from Solana. Then it writes a memo, audits it, publishes it, and checks its own call later."),
 dict(id='log', text=f"Here is the latest run, from the public log. It saw {num(lr['seen'])} new pools and rejected {num(rej)}. It published {num(len(lr['memos']))} memos, none blocked by the audit, in {num(lr['toolCalls'])} tool calls with {num(lr['toolFailures'])} failures."),
 dict(id='feed', text="Every memo lands in the feed with a verdict, avoid, caution or clear, and counts of red, yellow and green findings. There is no language model in the loop, so the agent cannot invent a figure."),
 dict(id='later', text="Six hours on, the card shows how the call turned out."),
 dict(id='memo', text=f"Open one. Buffett Inu got an AVOID. The ten biggest holders own {num(72)} percent of the supply, and one holder alone owns {num(38)} percent."),
 dict(id='evidence', text="Every highlighted number is a citation. Click the thirty-eight percent, and the exact CoinGecko response opens: the endpoint, the time it was fetched, and the field it came from."),
 dict(id='chain', text="Solana is the second source. For this token, the agent read the mint account itself over RPC: mint authority, revoked. It checks CoinGecko's flags against the chain, and if they disagree, it reports the chain's answer."),
 dict(id='audit', text="Before publishing, an auditor re-derives every claim from the stored evidence, and scans the text for stray numbers. One failure blocks the memo."),
 dict(id='tamper', text="Change a source value in your browser, and the audit names the claims that no longer match."),
 dict(id='outcome', text="Six hours later, the agent re-read this token. Its liquidity was down one hundred percent, and the call is logged as collapsed."),
 dict(id='check', text="Try it yourself. Paste any Solana token address, and the agent runs the same investigation live, then audits its own memo."),
 dict(id='record', text=f"The track record is public. Of {w(s6)} calls scored at six hours, {w(ac6)} of {w(a6)} AVOID calls collapsed, and so did {num(ca['collapsed6h'])} of {num(ca['scored6h'])} CAUTION calls. It is a small sample, under a day old, and nothing is back-filled."),
 dict(id='phone', text="It works on a phone, too."),
 dict(id='outro', text="Pool Scout. Live now, open source, and free to use. Data by CoinGecko, built on Solana."),
]
fix += [('thirty-eight percent', '38.1%'), ('seventy-two percent', '72.2%'), ('one hundred percent', '100%'), ('seventy-two hours', '72 hours'), ('thirty minutes', '30 minutes'), ('Six hours', '6 hours'), ('six hours', '6 hours'), ('Thirty minutes', '30 minutes'), ('AVOID', 'AVOID')]
# keep specific phrases first
fix.sort(key=lambda x: -len(x[0]))
json.dump(segs, open('vo.json', 'w'), indent=1); json.dump(fix, open('tmp/capfix.json', 'w'), indent=1)
for s in segs: print(s['id'], len(s['text'].split()), '|', s['text'])
print('words', sum(len(s['text'].split()) for s in segs))
