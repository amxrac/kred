# Kred

**Price wagers that settle themselves, with no keeper or bot, through Reactive Network.**

Built for the **Reactive Omni Buildathon**, track **Set It and Forget It**: personal automations anyone can build, no contract experience needed.

- Live app: [Kred](https://kred-13e.pages.dev/)

> Testnet only. Base Sepolia + Reactive Lasna. Stakes use test USDC with no real value.

I built Kred so my friends and I could settle our price bets without anyone having to check the price, decide who won or click a button. You make a call, a friend takes the other side, and Reactive Network settles it automatically.

## How it works
```mermaid
flowchart LR
  subgraph Base["Base Sepolia"]
    Feed["MockFeed\nAnswerUpdated"]
    Pair["Uniswap V2 pair\nSync"]
    Kred["Kred\nwagers and stakes"]
    Proxy["Callback proxy"]
  end
  subgraph Lasna["Reactive Lasna"]
    Sys["System contract\nsubscriptions and cron"]
    KR["KredReactive\nstreaks and hold"]
  end
  Feed -- price event --> Sys
  Pair -- price event --> Sys
  Kred -- WagerCreated, Settled, ... --> Sys
  Sys -- delivers events and cron ticks --> KR
  KR -- callback request --> Proxy
  Proxy -- settleYes --> Kred
```

### The loop

1. A price event happens on Base Sepolia: `AnswerUpdated` from the feed or `Sync` from the pool.
2. KredReactive receives it on Lasna and checks every watched wager in that market. A wager whose price is past its target starts a streak. A wager whose price moves back loses its streak.
3. A cron tick on Lasna checks the streaks. When a streak has lasted 60 seconds, KredReactive requests a callback.
4. Reactive delivers the callback to Kred on Base Sepolia, which calls `settleYes`. Winners claim their payouts afterward.
5. Kred emits `Settled`. KredReactive receives that event and drops the wager from its watch list.

### What Reactive does in Kred

- **Subscriptions:** KredReactive subscribes to `AnswerUpdated` from the feed, `Sync` from the pool, and Kred's own wager events.
- **Cron only when needed:** KredReactive subscribes to the cron topic only while at least one streak exists, and unsubscribes when none do. It doesn't pay for idle ticks.
- **Callbacks:** KredReactive asks Reactive to call `settleYes` on Kred. The first argument is sent as `address(0)`, and Reactive overwrites it with KredReactive's address. Kred checks that address, so only KredReactive can settle a wager.
- **Retries:** If a callback doesn't land, KredReactive retries once after 120 seconds, for two attempts in total.

### Why Reactive

Without Reactive, an off-chain keeper has to watch prices and send the settlement transaction, and everyone has to trust it to run. With Reactive, the watching, the hold timer, and the settlement trigger all happen on-chain. NNo off-chain keeper or server is required. Reactive automatically settles the Yes outcome when the price condition is met. Otherwise, anyone can finalize the wager after the deadline.

---

## Rules

1. **Create:** Pick a market, Above or Below, a target price, a duration (10 minutes, 1 day, 3 days or 7 days), Group or 1 vs 1, your side and your stake.
2. **Join:** Anyone can join for 30 minutes. In a Group wager, players join either side with any amount and can add stake. In a 1 vs 1, one opponent takes the opposite side with exactly the creator's stake. The creator can reserve the seat for one address.
3. **Lock:** After 30 minutes, joins close. If one side is empty, the wager becomes refundable.
4. **Hold:** After lock, Yes wins if the price stays past the target for 60 seconds in a row before the deadline. A move back resets the count. The deadline is the lock time plus the duration.
5. **Yes:** KredReactive settles the wager as `Yes` through a callback.
6. **No:** If the deadline passes without a completed hold, `No` wins. Anyone can finalize the wager, and claiming as a `No` player finalizes it too.
7. **Refund:** If one side was empty at lock, every player gets back exactly their stake.
8. **Claim:** Winnings and refunds are not sent automatically. Each player claims with one transaction.

**Limits:** The minimum stake is 1 USDC. Each market allows 20 active wagers at a time. A slot frees when a wager is settled or finalized.

**Payout:** `stake × pot ÷ winning side's total`, rounded down to the nearest unit of USDC (6 decimals). Rounding down can leave a few millionths of a USDC in the contract per wager. This dust stays in Kred.

---

## Design decisions

### A mock feed and a Uniswap V2 pool instead of Chainlink
- **Why:** A demo needs outcomes on demand. Testnet price feeds may update infrequently, so a wager could sit for hours with nothing to react to. Chainlink can also swap a feed's aggregator contract, and KredReactive's event sources are fixed at deployment, so a swap would silently cut it off.
- **Trade-off:** The prices aren't real, and anyone can move them.
- **Production path:** Subscribe to a real feed's aggregator, a deep liquidity pool, or a time-weighted average price that is hard to move.

### The feed's 30-second cooldown

Anyone can set the demo feed's price so judges can test a full loop themselves. A 30-second cooldown between updates stops one person from spamming it. The feed's owner (the deployer) is exempt.

### Exact-amount USDC approvals

The app approves exactly the stake, never an unlimited amount, and only when the current allowance is lower than the stake. If a contract were ever compromised, a wallet could lose at most what it approved. The cost is one extra approval transaction when the allowance runs short.

### One callback per market per tick

When several wagers in one market complete their hold together, KredReactive sends one callback that settles all of them. Measured gas for 20 wagers was 315,662. `callbackGasLimit` is 1,000,000, which leaves room above the 20-wager maximum.

### Hold progress read from Lasna

The wager page reads each live wager's hold progress straight from KredReactive on Lasna. It shows Reactive's own count, not an estimate. The app makes one call per live wager.

---

## Measured results

Full loop, from the origin event on Base Sepolia to the settle callback on Base Sepolia:

| Loop | Origin event → settled | Required hold | Overhead beyond the hold |
|---|---|---|---|
| Price feed (`AnswerUpdated`) | **64 s** | 60 s | about 4 s |
| Uniswap V2 pool (`Sync`) | **66 s** | 60 s | about 6 s |

- Origin on Base → Reactive: under 1 second.
- Hold plus waiting for the next cron tick: 64 seconds.
- Callback → settled on Base: 1 second (feed) and 2 seconds (pool).

The 60 seconds is a rule of the wager, not a delay. The system's own latency is the 4 to 6 seconds on top. Timestamps come from block times on both chains, with 1-second resolution.

Method and full data: [docs/LATENCY.md](docs/LATENCY.md)

---

## Deployed contracts

| Contract | Network | Address |
|---|---|---|
| Kred | Base Sepolia (84532) | [`0x3190…E13c`](https://sepolia.basescan.org/address/0x319049F16ad5A785F6738cA767E5a073776cE13c) |
| KredReactive | Reactive Lasna (5318007) | [`0x3519…fb37`](https://lasna.reactscan.net/address/0x35199F2Db3806fA933cF7eA753BaeF7Eb8fdfb37) |
| Test USDC | Base Sepolia | [`0x1169…f20c`](https://sepolia.basescan.org/address/0x11692dD6cb028d41DBF5bd7a7E2Aff92023Bf20c) |
| DEMO | Base Sepolia | [`0x797E…7284`](https://sepolia.basescan.org/address/0x797Eb8bcCf112663e3D21F870A1d7aE34cAB7284) |
| MockFeed (DEMO / USD) | Base Sepolia | [`0x64A3…bCcf`](https://sepolia.basescan.org/address/0x64A330d5553878f742eDd273fC6BA49E25F0bCcf) |
| Uniswap V2 pair (DEMO / USDC) | Base Sepolia | [`0x33E0…0d6`](https://sepolia.basescan.org/address/0x33E0ec12843c2026bE494fbAfA788872630fC0d6) |

Reactive callback proxy on Base Sepolia: `0x476F44b11F5C942c58f4c8E3d0300E5710743585`

---

## Try it yourself

### From the [app](https://kred-13e.pages.dev/)
1. Install MetaMask and switch to Base Sepolia.
2. Get a little Base Sepolia ETH for gas from a [faucet](https://faucet.quicknode.com/base).
3. Connect your wallet and click **Mint test USDC**.
4. Create a wager on the demo feed with a target just past the current price.
5. Join the other side from a second wallet.
6. Wait 30 minutes for the lock.
7. On the wager page, use **Move the demo price** to push the price past the target.
8. Watch the hold count to 60 seconds and the wager settle. Then claim from **My wagers**.

### From the terminal

Every step, with commands and expected results: [docs/SMOKE_TEST.md](docs/SMOKE_TEST.md)

### Test funds

- Base Sepolia ETH: [QuickNode faucet](https://faucet.quicknode.com/base)
- lREACT (only needed to deploy your own KredReactive): send Base Sepolia ETH to the Reactive faucet at `0x2afaFD298b23b62760711756088F75B7409f5967`. 1 ETH gives 100 lREACT, with a maximum of 5 ETH per transaction.

---

## Testing

The contracts have unit, fuzz and invariant tests in `contracts/test/`.

- `Kred.t.sol`: wager lifecycle, payouts, refunds and every revert.
- `KredReactive.t.sol`: streaks, hold timing, cron subscription and retries.
- `Integration.t.sol`: the full loop with both contracts together.
- `invariant/KredInvariant.t.sol` with `KredHandler.sol`: random sequences of creates, joins, settlements and claims.

**The harness:** `MockSystem` stands in for Reactive's system contract, so subscription and cron calls work in a local test. `ReactiveHarness` lets tests feed events into KredReactive's `react()` as Reactive would. They exist because Reactive's real environment can't run inside `forge test`. 

Run the suite:

```bash
cd contracts
forge test
```

---

## Running it yourself

### Prerequisites

- [Foundry](https://getfoundry.sh/)
- Node.js and npm for the frontend
- A Base Sepolia RPC URL and the Lasna RPC (`https://lasna-rpc.rnk.dev/`)
- A deployer wallet with Base Sepolia ETH and lREACT, imported with `cast wallet import deployer --interactive`

Set `BASE_SEPOLIA_RPC_URL` and `LASNA_RPC_URL` in `contracts/.env`.

### Deploy order

Run each from `contracts/`. Addresses are written to `deployments/testnet.json`.

1. `DeploySources.s.sol` on Base Sepolia: test USDC, DEMO, MockFeed and the Uniswap V2 pair.
2. `DeployReactive.s.sol` on Lasna: KredReactive, funded with lREACT.
3. `DeployKred.s.sol` on Base Sepolia: Kred, with KredReactive as its only callback sender.
4. `LinkKred.s.sol` on Lasna: tells KredReactive the Kred address.
5. `Verify.s.sol`: read-only checks across both chains.

```bash
forge script script/DeploySources.s.sol --rpc-url base_sepolia --account deployer --broadcast
forge script script/DeployReactive.s.sol --rpc-url lasna --account deployer --broadcast
forge script script/DeployKred.s.sol --rpc-url base_sepolia --account deployer --broadcast
forge script script/LinkKred.s.sol --rpc-url lasna --account deployer --broadcast
forge script script/Verify.s.sol
```

### Funding

Reactive bills callbacks to the contract that receives them, and debt blocks delivery until it's paid.

- **KredReactive on Lasna** pays for its own activity in lREACT. Top it up with `depositTo(address)` on the system contract.
- **Kred on Base Sepolia** pays for callback delivery. Top it up with `depositTo(address)` on the callback proxy.

`depositTo` pays off any debt first, then adds the rest as reserves. To check reserves and debt, call the system contract (Lasna) or the callback proxy (Base) for the contract's address.

### Frontend

```bash
cd web
npm install
echo "VITE_BASE_SEPOLIA_RPC=<your Base Sepolia RPC>" > .env.local
npm run dev
```

The contract ABIs in `src/generated.ts` come from the Foundry build through `@wagmi/cli`.

---

## Repo layout

```
kred/
├── contracts/            Foundry project
│   ├── src/              Kred, KredReactive, MockFeed, MockToken
│   ├── test/             unit, fuzz, integration and invariant tests
│   ├── script/           deploy, link and verify scripts
│   └── deployments/      testnet.json with all addresses
├── web/                  React + wagmi frontend
└── docs/
    ├── LATENCY.md        measured full-loop latency
    └── SMOKE_TEST.md     full loop from the terminal
```

## License
[LICENSE](LICENSE)
