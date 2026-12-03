# Kred live smoke tests (Base Sepolia ↔ Lasna)

End-to-end check per market: wager → price crosses target after lock →
KredReactive holds 60s → cron fires → `settleYes` callback → Kred settles Yes →
winner claims. Both markets passed on testnet.

Run all commands from `contracts/` (paths are relative to it). Requires bash and `jq`.

## Prerequisites
- Contracts deployed and linked. `forge script script/Verify.s.sol` shows `failures 0`.
- Keystores: `deployer` (holds mock USDC from DeploySources) and `player2`.
- KredReactive funded with lREACT and Kred has callback reserves on the proxy.

## Variables and helpers (bash + jq)
```bash
export USDC=$(jq -r .usdc deployments/testnet.json)
export DEMO=$(jq -r .demo deployments/testnet.json)
export FEED=$(jq -r .feed deployments/testnet.json)
export PAIR=$(jq -r .pair deployments/testnet.json)
export KRED=$(jq -r .kred deployments/testnet.json)
export REACTIVE=$(jq -r .reactive deployments/testnet.json)
export P2=0x...            # player2 address
B="--rpc-url base_sepolia"; L="--rpc-url lasna"
W='getWager(uint256)((address,uint32,uint8,uint8,uint8,uint8,uint8,address,uint40,uint40,uint16,uint256,uint128,uint128))'
M='markets(uint32)(uint8,address,bool,uint256,uint256,uint256,uint256,uint256)'

# Labelled wager fields: wager <id>
wager() { paste <(printf '%s\n' creator marketId direction winner mode duration status invitee lockTs deadline playerCount target totalYes totalNo) \
                <(cast call $KRED "$W" $1 $B | tr -d '()' | tr ',' '\n'); }
# Labelled KredReactive market fields: market <1|2>
market() { paste <(printf '%s\n' kind source assetIsToken0 feedScale assetScale quoteScale lastPrice lastBlock) \
                 <(cast call $REACTIVE "$M" $1 $L); }
# Seconds until a wager's lockTs (negative = lock passed): lockin <id>
lockin() { local t=$(cast call $KRED "$W" $1 $B | tr -d '()' | tr ',' '\n' | sed -n 9p | awk '{print $1}'); echo $((t - $(date +%s))); }
```

## Reference values
| Item | Value |
|---|---|
| Market IDs | 1 = feed, 2 = pool (0 = unknown, reverts) |
| Enums (all passed as uint8) | Direction 0 = Above. Mode 1 = Group. Duration 0 = TenMinutes. Side 1 = Yes, 2 = No |
| Status | 1 = Open, 2 = Settled, 3 = Refundable |
| Stake | USDC, 6 decimals (100 USDC = `100000000`) |
| Target / lastPrice | price, 18 decimals (2,100 = `2100000000000000000000`) |
| Feed price | 8 decimals (2,200 = `220000000000`) |
| Pool | USDC = token0, DEMO = token1. price = USDC reserve / DEMO reserve |
| Join window / hold / duration | 30 min / 60 s / 10 min |

## One-time setup (per wallet)
`player2` needs Base Sepolia ETH for gas and mock USDC for stakes. `mint` is open,
so any wallet can mint its own USDC; no other USDC is needed.
```bash
cast send $P2 --value 0.002ether $B --account deployer
cast send $USDC "mint(address,uint256)" $P2 1000000000 $B --account deployer
cast send $USDC "approve(address,uint256)" $KRED $(cast max-uint) $B --account deployer
cast send $USDC "approve(address,uint256)" $KRED $(cast max-uint) $B --account player2
```

## Timing rule (both markets)
Cross the target **after lockTs** and at least ~3 min before the deadline. Crossing
earlier starts the streak early and bills a cron tick every ~10 s until lock.
Check with `lockin $ID`: a negative number means the lock has passed.

---

## Test A: feed market (market 1)
**A1. Set the feed price to 2,000, below the 2,100 target used in A2, and confirm delivery**
```bash
cast send $FEED "setPrice(int256)" 200000000000 $B --account deployer
market 1
```
Expect: `lastPrice` = `2000000000000000000000`.

**A2. Create and join**
```bash
cast send $KRED "createWager(uint32,uint8,uint8,uint8,uint256,uint8,uint128,address)" \
  1 0 1 0 2100000000000000000000 1 100000000 0x0000000000000000000000000000000000000000 \
  $B --account deployer
ID=$(cast call $KRED "nextWagerId()(uint256)" $B); echo $ID
cast send $KRED "join(uint256,uint8,uint128)" $ID 2 100000000 $B --account player2
wager $ID
cast call $REACTIVE "activeCount()(uint256)" $L
cast call $REACTIVE "cronActive()(bool)" $L
```
Expect: `marketId` 1, `status` 1, `playerCount` 2, `totalYes` and `totalNo` `100000000`.
activeCount `1`. cronActive `false`.

**A3. After lockTs, cross the target**
```bash
lockin $ID                       # wait until negative
cast send $FEED "setPrice(int256)" 220000000000 $B --account deployer
cast call $REACTIVE "cronActive()(bool)" $L
```
Expect: cronActive `true`. Then go to **Confirm settlement and claim**.

---

## Test B: pool market (market 2)
**B1. Baseline price (once after deployment).** KredReactive misses the pair's
initial `Sync`, so re-emit it. Skip if `market 2` already shows a non-zero `lastPrice`.
```bash
cast send $PAIR "sync()" $B --account deployer
market 2
```
Expect: `kind` 1, `assetScale` 1, `quoteScale` `1000000000000`,
`lastPrice` `2000000000000000000000`.

**B2. Create and join**: same as A2 with market `2`:
```bash
cast send $KRED "createWager(uint32,uint8,uint8,uint8,uint256,uint8,uint128,address)" \
  2 0 1 0 2100000000000000000000 1 100000000 0x0000000000000000000000000000000000000000 \
  $B --account deployer
ID=$(cast call $KRED "nextWagerId()(uint256)" $B); echo $ID
cast send $KRED "join(uint256,uint8,uint128)" $ID 2 100000000 $B --account player2
wager $ID
```
Expect: same as A2, with `marketId` 2.

**B3. After lockTs, cross the target.** Transfer then sync **back to back**: a
transfer alone emits no `Sync`, and the excess can be taken with `skim()` until synced.
```bash
lockin $ID                       # wait until negative
cast send $USDC "transfer(address,uint256)" $PAIR 200000000000 $B --account deployer   # +200,000 USDC
cast send $PAIR "sync()" $B --account deployer
market 2
cast call $REACTIVE "cronActive()(bool)" $L
```
Expect: `lastPrice` above `2100000000000000000000`. Each run adds 200,000 USDC
and 100 DEMO in total, so the exact value shrinks slightly per run: 2,200 the
first time, 2,181.8 the second. cronActive `true`. Then go to **Confirm settlement
and claim**.

**B4. Reset to 2,000 (after each B run).** If the price was 2,000 before B3,
adding 100 DEMO always restores exactly 2,000, because 200,000 USDC / 2,000 = 100 DEMO.
```bash
cast send $DEMO "transfer(address,uint256)" $PAIR 100000000000000000000 $B --account deployer
cast send $PAIR "sync()" $B --account deployer
market 2
```
Expect: `lastPrice` = `2000000000000000000000`.

---

## Confirm settlement and claim (both markets)
Wait 60–90 s after the price update that moved the price beyond the target (A3 or B3).
```bash
wager $ID
cast call $REACTIVE "activeCount()(uint256)" $L
cast call $REACTIVE "cronActive()(bool)" $L
cast send $KRED "claim(uint256)" $ID $B --account deployer
forge script script/Verify.s.sol
```
Expect: `status` 2, `winner` 1. activeCount `0`. cronActive `false`.
deployer receives `200000000` (200 USDC). Verify `failures 0`.

The settlement events are visible in the block explorers, not the app:
`Settled` under Kred's Events tab on https://sepolia.basescan.org, and `Fired`
on KredReactive at https://lasna.reactscan.net.

## Troubleshooting
| Symptom | Check |
|---|---|
| `BeforeLock` on claim | Lock not passed. Claim only after `status` 2 |
| `BeforeDeadline` on claim | Not settled and deadline not reached |
| `lastPrice` stays 0 | Subscription not working. Check `setKred` and KredReactive debt |
| Not settled ~3 min after crossing | `cast call $REACTIVE "watches(uint256)" $ID $L`: is `since` non-zero? |
| Streak started, no settle | Verify for debt. Check Reactscan for `ReactiveContractReverted`, and Basescan for proxy `CallbackFailure` |
| cronActive `true` with activeCount `0` | KredReactive is still subscribed to cron with nothing to settle, so it keeps paying for ticks. `cast call $REACTIVE "streaks()(uint256)" $L` should be 0. If it isn't, the streak count is out of sync |
| Pool already above target | Reset (B4) or pick a target relative to the current price |
| Low lREACT | `cast send 0x8888888888888888888888888888888888888888 "depositTo(address)" $REACTIVE --value 10ether $L --account deployer` |
