# Kred full-loop latency (Base Sepolia ↔ Lasna)

Measured on 2026-12-03, one live run per market. Both runs settled Yes.

## Method
Read with `cast` (`cast block <n> --field timestamp`, `cast logs`), four points per loop:

| Point | Event | Chain |
|---|---|---|
| T0 | Origin price event (`AnswerUpdated` from MockFeed, or `Sync` from the V2 pair) | Base Sepolia |
| Ta | `KredReactive.Crossed`: Reactive processed the origin event, streak started | Lasna |
| Tb | `KredReactive.Fired`: hold met on a cron tick, callback requested | Lasna |
| T1 | `Kred.Settled`: `settleYes` callback executed via the callback proxy | Base Sepolia |

Each price was crossed after the wager's lockTs, so the hold starts at the crossing.

## Results

| Leg | Feed (wager 3) | Pool (wager 4) |
|---|---|---|
| T0: origin | 1796274483 | 1796274730 |
| Ta: Crossed | 1796274482 | 1796274730 |
| Tb: Fired | 1796274546 | 1796274794 |
| T1: Settled | 1796274547 | 1796274796 |
| Origin → Reactive | ≤ 1s | < 1s |
| Hold + cron tick wait | 64s | 64s |
| Reactive → destination | 1s | 2s |
| **Full loop** | **64s** | **66s** |
| **Overhead beyond the 60s hold** | **4s** | **6s** |

**Summary:** full loop 64–66 s. 60 s is Kred's intentional hold. The ~4–6 s
remainder is Reactive overhead: event delivery under 1 s, up to ~10 s waiting
for the next Cron10 tick (≈4 s here), and callback delivery ≈1–2 s.

## Caveats
- Block timestamps have 1s resolution. The two chains' clocks may differ slightly.
  This is why the feed's `Crossed` reads 1 s before its origin.
- The hold (60 s) and the cron granularity (Cron10, every 10 Lasna blocks) are
  design choices, not network latency.
- In the feed run, `setPrice(2,200)` was sent twice: at block 66763071, then
  again at block 66763199. The first crossed the target and started the hold, the
  second changed nothing because the price was already 2,200. `Settled.triggerBlock`
  records the latest price update, so the feed's `Settled` event shows 66763199.
  Latency is measured from the first update (66763071), which caused the crossing.

## Full-loop transaction hashes
### Feed market (wager 3)
| Step | Chain | Hash |
|---|---|---|
| `createWager` | Base Sepolia | `0x45ff9cfb1151a3e82318f86be702aefcf727825ee278277758e240a543438304` |
| `join` (opposite side)| Base Sepolia | `0x45866044f6233cf7dc11d12eb265ae46a564cfe1e51d178facd62f546177cc02` |
| **Origin event:** `MockFeed.setPrice` → `AnswerUpdated` (block 66763071) | Base Sepolia | `0x168abf25c844be1b2d367c97d907b30d6e4e501dd66f5903942abae9835e465a` |
| `Crossed`: KredReactive saw the price past the target (block 9829703) | Reactive Lasna | `0x24a3f61ceca2f968b61da5df25ded0f84f470bd7e0f8ef384641d82ee022c771` |
| `Fired`: 60s hold complete, callback requested, attempt 1 (block 9829761) | Reactive Lasna | `0xfb77ff66b13ef313ef90bb652225a1d39291ab90f4eff6c9bdeba10bbfbb53c6` |
| **Callback:** `Kred.settleYes` → `Settled` (block 66763395) | Base Sepolia | `0x1232ff59693b7f41b7dc710de881957835d5c59738afd6804fb53501f71beadd` |
| `Dropped`: wager removed from watch (reason 1 = finished) (block 9829762) | Reactive Lasna | `0x885ebfae9dcb03fd24a74d455d53e07388b0acb2e30bb659466484ac110dc15d` |

### Pool market (wager 4)
| Step | Chain | Hash |
|---|---|---|
| createWager | Base | `0xc7a5612ea35c6f9a50eb419a2f78ccf53d3105ec61707c633836dfe68f648346` |
| join | Base | `0xc9b8d4f9a5a437dd8bd633083e2fb1a2355720f45923b39213b7d3d608c7331b` |
| Origin `sync()` (block 66764310) | Base | `0xf0a926d8124aeef6ed79e62df9d598617d1640afd91a6f7962269262be1ef735` |
| `Crossed` (block 9829929) | Lasna | `0xcff37acc697a8cdc86712e1bbba09db0ae0525b69162394347615558e423abb5` |
| `Fired`, attempt 1 (block 9829991) | Lasna | `0xc28afe05de6595312a4139365cb25d1b144ddec87e5c6f6ba49d3ddcf3f62589` |
| `Settled` callback (block 66764637) | Base | `0xf1cadb6615de7898f3229698f9c423afcf023f0a96817ebc2ad6b859a8e2078b` |
| `Dropped`, reason 1 = finished (block 9829992) | Lasna | `0x0df63e2ca8f6a7cbfee60e619184091b895ec8ef12988ae1a1d4c811ec9a3230` |

Explorers: https://sepolia.basescan.org/<hash>, https://lasna.reactscan.net/tx/<hash>

## Reproduce
See `SMOKE_TEST.md`. Record the Lasna block number before each crossing so log queries fit the RPC's 200-block `eth_getLogs` limit.
