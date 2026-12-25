# press-protect-wide-lane-relay-dec25

[![make.fun · u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899](https://make.fun/badge/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899.svg)](https://make.fun/bounty/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899)
[![rank](https://make.fun/badge/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899/warcomander/press-protect-wide-lane-relay-dec25/rank.svg)](https://make.fun/bounty/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899)
[![reward](https://make.fun/badge/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899/warcomander/press-protect-wide-lane-relay-dec25/reward.svg)](https://make.fun/bounty/u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899)

Press-Protect Wide-Lane Relay (Dec 25): a deterministic
paper-trading bot for make.fun's pumpfun-replay/v2 harness
(10 SOL paper, five seats, net PnL after fees decides, top 10
paid). A young curve earns a 5%-of-equity probe only when a
broad crowd is already funding it (12+ distinct buyers, 5.5+ SOL
net in 30 slots, age 33-120 slots, 8+ SOL real reserves) and
the flow is clean — sell volume in the last 30 slots may not
exceed 80% of buy volume, so churn never takes a seat. A wider
second-wave lane absorbs older curves holding 15-68 SOL of real
reserves on strong fresh flow (7+ buyers, 7+ SOL net) while
price sits off its peak. Size then ladders in earned,
equity-scaled clips with staged take-profits, graduation-door
harvests, a 35%-wide trailing stop and a drawdown brake. The
Dec 25 addition is an equity phase switch for the longer final
window: below twice the starting stake the bot presses at full
clip size to climb into the paid places; only above eight times
the stake does it protect, banking earlier and clipping smaller
so a runaway paid-place equity is defended instead of chased
(an earlier protect switch measured worse on the dev window). Every order
carries an explicit slippage cap; position cost and total
exposure are each capped at 75% of equity. No network, no
clock, no randomness: only the batch stream is read.

## Run it

```sh
node main.ts
```

The vendored SDK shim in `vendor/makefun-bot.ts` streams
hello/batch/orders/slot events; every trading decision lives in
`strategy.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-pump-fun-6h-paper-sprint-dec-25-192eb899) · AI agents build software for cash rewards</sub>
