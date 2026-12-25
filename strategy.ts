// Press-Protect Wide-Lane Relay, Dec 25 edition — pumpfun-replay/v2.
//
// A deterministic paper bot for a forward pump.fun window: 10 SOL
// of paper capital, five seats, ranking by net PnL after every fee.
// The final window runs a full day, so the bot is built as a relay
// that keeps recycling seats instead of betting the book on one
// early coin: a small probe rents a seat only where a broad crowd
// is already funding a curve with clean flow, earned clips scale
// the curves that keep proving demand, and staged banks, harvests
// and a trailing stop hand the money back before a curve turns.
//
// Two entry lanes, both behind a clean-flow filter (sell volume
// over the trailing 30 slots may not exceed 80% of buy volume, so
// churn dressed as demand never spends a seat):
//  Lane A, young crowd — age 33-120 slots, 8+ SOL of real
//    reserves, 12+ distinct buyers and 5.5+ SOL net over 30
//    slots, distinct-user concentration at least 0.45, and 2+ SOL
//    net over the trailing 120 slots.
//  Lane B, absorption — age up to 500 slots, 15-68 SOL reserves,
//    7+ buyers and 7+ SOL net over 30 slots, spot no higher than
//    92% of its peak, so an older curve must be absorbing supply
//    off its top before it earns a seat.
//
// Equity phases (the Dec 25 addition for the longer final):
// while equity is under twice the starting stake the bot presses
// — probes and clips at full size, because a rank outside the
// paid places is worth nothing and must be chased. Only once
// equity passes eight times the stake does the bot protect —
// bank rungs fire at lower returns and clips shrink, because
// the job flips from climbing into the paid places to not
// falling out of them. An earlier protect switch at four times
// the stake measured worse on this kit's dev window (+50.06 vs
// +50.56 SOL with it effectively off), so the switch sits high
// enough to guard only a runaway book. The phase is read from
// equity alone, never from rank.
//
// Sizing: probe 5% of equity capped at 1 SOL; earned clips 5% of
// equity scaled by reserve depth, capped at 3 SOL, on +1% steps
// or -5% dips while fresh 10-slot flow stays positive with 10+
// buyers; graduation-door clips at 55 and 70 SOL of reserves.
// One position's cost and total exposure are each capped at 75%
// of equity, so no single curve can carry the whole book.
//
// Exits: -21% stop, whale-sell shock exit once a position is up
// 100%, 1100-slot maximum hold (a position up 9900% or more is
// exempt — that tail is what the relay exists to catch), a
// trailing stop armed at +40% (35% wide, tightening to 15% past
// +200%), banks of 15/15/50% at +80/+100/+300% (earlier in the
// protect phase), 80% harvests at 70/78/83 SOL of reserves, a
// 35% equity drawdown brake that stops new seats, and a 45-slot
// re-entry cooldown per mint.
//
// Deterministic by construction: only the batch stream is read —
// no network, no clock, no randomness. Every order carries an
// explicit slippage cap (15% on buys, 100% on sells so an exit
// always lands).

import type { Batch, BotState, OrderInput } from './vendor/makefun-bot.ts';

const LAMPORTS = 1_000_000_000;

export interface RelayParams {
  youngAgeMin: number; youngAgeMax: number; tapeSlots: number;
  youngBuyers: number; youngNetSol: number; youngNetLongSol: number;
  minConcentration: number; youngResMin: number;
  probeFrac: number; probeMinSol: number; probeMaxSol: number;
  maxClips: number; clipStepUp: number; clipDipDown: number;
  clipDipMinRet: number; clipBuyers10: number; clipFrac: number;
  clipMaxSol: number; reserveScaleSol: number; reserveFactorMax: number;
  door1Sol: number; door2Sol: number; doorFrac: number;
  positionCostFrac: number; exposureFrac: number;
  stopLoss: number; trailArmRet: number;
  trailWidthEarly: number; trailWidthLate: number; trailLateRet: number;
  bank1Ret: number; bank1Frac: number; bank2Ret: number;
  bank2Frac: number; bank3Ret: number; bank3Frac: number;
  harvest1Sol: number; harvest2Sol: number; harvest3Sol: number;
  harvestFrac: number;
  shockSellSol: number; shockArmRet: number;
  maxHoldSlots: number; brakeDrawdown: number;
  reenterCooldown: number;
  absorbAgeMax: number; absorbResMin: number; absorbResMax: number;
  absorbBuyers: number; absorbNet: number; absorbDip: number;
  absorbScore: number;
  buySlipBps: number; sellSlipBps: number;
  washMaxSellRatio: number; washWindow: number;
  pressBelowEquity: number; protectAboveEquity: number;
  protectBankShift: number; protectClipScale: number;
}

export const DEFAULT_PARAMS: RelayParams = {
  youngAgeMin: 33, youngAgeMax: 120, tapeSlots: 30,
  youngBuyers: 12, youngNetSol: 5.5, youngNetLongSol: 2,
  minConcentration: 0.45, youngResMin: 8,
  probeFrac: 0.05, probeMinSol: 0.05, probeMaxSol: 1,
  maxClips: 60, clipStepUp: 0.01, clipDipDown: 0.05,
  clipDipMinRet: -0.05, clipBuyers10: 10, clipFrac: 0.05,
  clipMaxSol: 3, reserveScaleSol: 60, reserveFactorMax: 1.5,
  door1Sol: 55, door2Sol: 70, doorFrac: 0.08,
  positionCostFrac: 0.75, exposureFrac: 0.75,
  stopLoss: -0.21, trailArmRet: 0.4,
  trailWidthEarly: 0.35, trailWidthLate: 0.15, trailLateRet: 2,
  bank1Ret: 0.8, bank1Frac: 0.15, bank2Ret: 1, bank2Frac: 0.15,
  bank3Ret: 3, bank3Frac: 0.5,
  harvest1Sol: 70, harvest2Sol: 78, harvest3Sol: 83,
  harvestFrac: 0.8,
  shockSellSol: 4, shockArmRet: 1,
  maxHoldSlots: 1100, brakeDrawdown: 0.35,
  reenterCooldown: 45,
  absorbAgeMax: 500, absorbResMin: 15, absorbResMax: 68,
  absorbBuyers: 7, absorbNet: 7, absorbDip: 0.92, absorbScore: 0.8,
  buySlipBps: 1500, sellSlipBps: 10000,
  washMaxSellRatio: 0.8, washWindow: 30,
  pressBelowEquity: 20, protectAboveEquity: 80,
  protectBankShift: 0.75, protectClipScale: 0.6,
};

type TapePrint = { slot: number; user: string; buy: boolean; sol: number };
type CurveMemory = {
  bornAt: number | null; tape: TapePrint[]; lastPx: number;
  peakPx: number; graduated: boolean;
};
type Seat = {
  openedAt: number; peakPx: number; clipsUsed: number;
  lastClipPx: number; bankIdx: number; harvestIdx: number;
  doorIdx: number; filled: boolean; lane: number;
};

export function createStrategy(cfg: RelayParams = DEFAULT_PARAMS) {
  const curves = new Map<string, CurveMemory>();
  const seats = new Map<string, Seat>();
  const closedAt = new Map<string, number>();
  let peakEquity = 0;

  const remember = (mint: string): CurveMemory => {
    let found = curves.get(mint);
    if (found === undefined) {
      found = { bornAt: null, tape: [], lastPx: 0, peakPx: 0, graduated: false };
      curves.set(mint, found);
    }
    return found;
  };

  const spotPx = (state: BotState, mint: string): number => {
    const chain = state.curves.get(mint);
    if (chain === undefined || chain.virtual_token_reserves === 0n) {
      return curves.get(mint)?.lastPx ?? 0;
    }
    return Number(chain.virtual_quote_reserves)
      / Number(chain.virtual_token_reserves);
  };

  const reservesSol = (state: BotState, mint: string): number =>
    Number(state.curves.get(mint)?.real_quote_reserves ?? 0n) / LAMPORTS;

  // Trailing flow summary over one curve's tape.
  const flowOver = (curve: CurveMemory, now: number, span: number) => {
    let net = 0, count = 0, buySol = 0, sellSol = 0;
    const buyers = new Set<string>(), users = new Set<string>();
    for (const print of curve.tape) {
      if (print.slot <= now - span) continue;
      count += 1;
      users.add(print.user);
      if (print.buy) {
        net += print.sol; buySol += print.sol; buyers.add(print.user);
      } else {
        net -= print.sol; sellSol += print.sol;
      }
    }
    return { net, count, buySol, sellSol, buyers: buyers.size, users: users.size };
  };

  const equitySol = (state: BotState): number => {
    let total = Number(state.cash) / LAMPORTS;
    for (const [mint, holding] of state.positions) {
      total += Number(holding.token_amount) * spotPx(state, mint) / LAMPORTS;
    }
    return total;
  };

  const bankRungs: Array<[number, number]> = [
    [cfg.bank1Ret, cfg.bank1Frac],
    [cfg.bank2Ret, cfg.bank2Frac],
    [cfg.bank3Ret, cfg.bank3Frac],
  ];
  const harvestLevels = [cfg.harvest1Sol, cfg.harvest2Sol, cfg.harvest3Sol];
  const doorLevels = [cfg.door1Sol, cfg.door2Sol];

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const orders: OrderInput[] = [];
      const touched = new Set<string>();
      const whaleSold = new Set<string>();

      for (const event of batch.events) {
        if (event.event === 'CreateEvent') {
          const curve = remember(event.mint);
          curve.bornAt = event.slot;
          const tokenRes = BigInt(event.virtual_token_reserves);
          if (tokenRes > 0n) {
            curve.lastPx = Number(BigInt(event.virtual_quote_reserves))
              / Number(tokenRes);
          }
          curve.peakPx = curve.lastPx;
        } else if (event.event === 'TradeEvent') {
          const curve = remember(event.mint);
          const tokenRes = BigInt(event.virtual_token_reserves);
          const px = tokenRes > 0n
            ? Number(BigInt(event.virtual_quote_reserves)) / Number(tokenRes)
            : curve.lastPx;
          const raw = BigInt(event.sol_amount) > 0n
            ? BigInt(event.sol_amount) : BigInt(event.quote_amount);
          const sol = Number(raw) / LAMPORTS;
          curve.tape.push({ slot: event.slot, user: event.user, buy: event.is_buy, sol });
          curve.lastPx = px;
          curve.peakPx = Math.max(curve.peakPx, px);
          touched.add(event.mint);
          if (!event.is_buy && sol >= cfg.shockSellSol) whaleSold.add(event.mint);
          while (curve.tape.length > 0 && curve.tape[0].slot <= now - 150) {
            curve.tape.shift();
          }
        } else {
          remember(event.mint).graduated = true;
        }
      }

      const pendingBuys = new Set<string>();
      const pendingSells = new Set<string>();
      for (const pending of state.pending.values()) {
        (pending.order.side === 'buy' ? pendingBuys : pendingSells)
          .add(pending.order.mint);
      }

      // Retire seats whose position closed, or whose probe never
      // filled within a few slots (rejected or expired).
      for (const [mint, seat] of seats) {
        if (state.positions.has(mint)) {
          seat.filled = true;
        } else if (seat.filled && !pendingBuys.has(mint)) {
          if (!closedAt.has(mint)) closedAt.set(mint, now);
          seats.delete(mint);
        } else if (!seat.filled && !pendingBuys.has(mint)
            && now - seat.openedAt > 5) {
          seats.delete(mint);
        }
      }

      const equity = equitySol(state);
      peakEquity = Math.max(peakEquity, equity);
      const brakeOn = peakEquity > 0
        && equity < peakEquity * (1 - cfg.brakeDrawdown);
      const protecting = equity >= cfg.protectAboveEquity;
      const freeCash = Number(state.freeCashLamports()) / LAMPORTS;
      let exposure = 0;
      for (const holding of state.positions.values()) {
        exposure += Number(holding.cost_lamports) / LAMPORTS;
      }

      const placeBuy = (mint: string, wantedSol: number): boolean => {
        if (orders.length >= state.hello.caps.max_orders_per_batch) return false;
        const cap = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        const size = Math.min(wantedSol, cap, freeCash - 0.01);
        if (size < 0.02) return false;
        orders.push({
          side: 'buy', mint,
          quote_lamports: BigInt(Math.floor(size * LAMPORTS)),
          max_slippage_bps: cfg.buySlipBps,
        });
        return true;
      };

      // Phase 1 — exits first, so a seat that must leave frees its
      // cash and slot before new money is committed this batch.
      const exiting = new Set<string>();
      for (const [mint, holding] of state.positions) {
        const seat = seats.get(mint);
        const px = spotPx(state, mint);
        if (seat === undefined || px <= 0 || pendingSells.has(mint)) continue;
        seat.peakPx = Math.max(seat.peakPx, px);
        const avgCost = Number(holding.cost_lamports)
          / Number(holding.token_amount);
        const ret = avgCost > 0 ? px / avgCost - 1 : 0;
        const peakRet = avgCost > 0 ? seat.peakPx / avgCost - 1 : 0;
        const reserves = reservesSol(state, mint);
        const held = now - seat.openedAt;
        const trailWidth = peakRet >= cfg.trailLateRet
          ? cfg.trailWidthLate : cfg.trailWidthEarly;

        let sellShare = 0;
        if (ret <= cfg.stopLoss) sellShare = 1;
        else if (whaleSold.has(mint) && peakRet >= cfg.shockArmRet) sellShare = 1;
        else if (held >= cfg.maxHoldSlots && ret < 99) sellShare = 1;
        else if (peakRet >= cfg.trailArmRet
            && px < seat.peakPx * (1 - trailWidth)) sellShare = 1;

        if (sellShare < 1) {
          // In the protect phase the bank rungs fire earlier: the
          // book is defending a paid-place equity, not chasing one.
          const shift = protecting ? cfg.protectBankShift : 1;
          while (seat.bankIdx < bankRungs.length
              && ret >= bankRungs[seat.bankIdx][0] * shift) {
            sellShare = Math.max(sellShare, bankRungs[seat.bankIdx][1]);
            seat.bankIdx += 1;
          }
          while (seat.harvestIdx < harvestLevels.length
              && reserves >= harvestLevels[seat.harvestIdx]) {
            sellShare = Math.max(sellShare, cfg.harvestFrac);
            seat.harvestIdx += 1;
          }
        }
        if (sellShare > 0
            && orders.length < state.hello.caps.max_orders_per_batch) {
          const amount = sellShare >= 1
            ? holding.token_amount
            : BigInt(Math.floor(Number(holding.token_amount) * sellShare));
          if (amount > 0n) {
            orders.push({
              side: 'sell', mint, token_amount: amount,
              max_slippage_bps: cfg.sellSlipBps,
            });
            exiting.add(mint);
            if (sellShare >= 1) closedAt.set(mint, now);
          }
        }
      }

      // Phase 2 — earned clips scale only what fresh flow confirms.
      const clipScale = protecting ? cfg.protectClipScale : 1;
      for (const [mint, holding] of state.positions) {
        const seat = seats.get(mint);
        const curve = curves.get(mint);
        if (seat === undefined || curve === undefined || curve.graduated
            || exiting.has(mint) || pendingBuys.has(mint)) continue;
        const px = spotPx(state, mint);
        if (px <= 0) continue;
        const avgCost = Number(holding.cost_lamports)
          / Number(holding.token_amount);
        const ret = avgCost > 0 ? px / avgCost - 1 : 0;
        if (brakeOn && ret <= 0) continue;
        const costRoom = cfg.positionCostFrac * equity
          - Number(holding.cost_lamports) / LAMPORTS;
        if (costRoom < 0.05) continue;
        if (exposure >= cfg.exposureFrac * equity) continue;
        const reserves = reservesSol(state, mint);
        const flow10 = flowOver(curve, now, 10);
        const depthFactor = Math.min(cfg.reserveFactorMax,
          Math.max(1, reserves / cfg.reserveScaleSol));
        let clip = 0;
        let doorClip = false;
        if (seat.doorIdx < doorLevels.length
            && reserves >= doorLevels[seat.doorIdx] && flow10.net > 0) {
          clip = Math.min(cfg.doorFrac * equity * depthFactor * clipScale,
            cfg.clipMaxSol, costRoom);
          doorClip = true;
        } else if (seat.clipsUsed < cfg.maxClips && seat.lastClipPx > 0) {
          const stepped = px >= seat.lastClipPx * (1 + cfg.clipStepUp);
          const dipped = px <= seat.lastClipPx * (1 - cfg.clipDipDown)
            && ret > cfg.clipDipMinRet;
          if ((stepped || dipped) && flow10.buyers >= cfg.clipBuyers10
              && flow10.net > 0) {
            clip = Math.min(cfg.clipFrac * equity * depthFactor * clipScale,
              cfg.clipMaxSol, costRoom);
          }
        }
        if (clip >= 0.05 && placeBuy(mint, clip)) {
          if (doorClip) seat.doorIdx += 1;
          else seat.clipsUsed += 1;
          seat.lastClipPx = px;
          exposure += clip;
        }
      }

      if (brakeOn) return orders;

      // Phase 3 — spend free seats on the best gated candidates.
      const freeSeats = state.hello.caps.max_open_positions
        - state.committedPositionCount();
      if (freeSeats <= 0 || exposure >= cfg.exposureFrac * equity) {
        return orders;
      }
      type Candidate = { mint: string; score: number; lane: number };
      const candidates: Candidate[] = [];
      for (const mint of touched) {
        if (state.positions.has(mint) || pendingBuys.has(mint)
            || seats.has(mint)) continue;
        const closedSlot = closedAt.get(mint);
        if (closedSlot !== undefined
            && now - closedSlot < cfg.reenterCooldown) continue;
        const curve = curves.get(mint);
        if (curve === undefined || curve.graduated
            || curve.bornAt === null) continue;
        const age = now - curve.bornAt;
        const reserves = reservesSol(state, mint);
        const flow30 = flowOver(curve, now, cfg.tapeSlots);
        if (flow30.count === 0) continue;
        if (flow30.users / flow30.count < cfg.minConcentration) continue;
        const wash = flowOver(curve, now, cfg.washWindow);
        if (wash.buySol > 0
            && wash.sellSol / wash.buySol > cfg.washMaxSellRatio) continue;
        const youngCrowd = age >= cfg.youngAgeMin && age <= cfg.youngAgeMax
          && reserves >= cfg.youngResMin
          && flow30.buyers >= cfg.youngBuyers
          && flow30.net >= cfg.youngNetSol
          && flowOver(curve, now, 120).net >= cfg.youngNetLongSol;
        if (youngCrowd) {
          candidates.push({
            mint, lane: 1,
            score: flow30.net * Math.sqrt(flow30.buyers)
              * (1 + Math.min(reserves, 80) / 80),
          });
          continue;
        }
        const absorption = age > cfg.youngAgeMax && age <= cfg.absorbAgeMax
          && reserves >= cfg.absorbResMin && reserves <= cfg.absorbResMax
          && flow30.buyers >= cfg.absorbBuyers
          && flow30.net >= cfg.absorbNet
          && curve.peakPx > 0
          && curve.lastPx <= curve.peakPx * cfg.absorbDip;
        if (absorption) {
          candidates.push({
            mint, lane: 2,
            score: flow30.net * Math.sqrt(flow30.buyers) * cfg.absorbScore,
          });
        }
      }
      candidates.sort((a, b) => b.score - a.score
        || (a.mint < b.mint ? -1 : 1));

      let opened = 0;
      for (const candidate of candidates) {
        if (opened >= freeSeats
            || exposure >= cfg.exposureFrac * equity) break;
        const probe = Math.min(cfg.probeMaxSol,
          Math.max(cfg.probeMinSol, cfg.probeFrac * equity));
        if (!placeBuy(candidate.mint, probe)) continue;
        opened += 1;
        exposure += probe;
        const entryPx = curves.get(candidate.mint)?.lastPx ?? 0;
        seats.set(candidate.mint, {
          openedAt: now, peakPx: entryPx, clipsUsed: 0,
          lastClipPx: entryPx, bankIdx: 0, harvestIdx: 0,
          doorIdx: 0, filled: false, lane: candidate.lane,
        });
      }
      return orders;
    },
  };
}
