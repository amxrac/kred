import type { ReactNode } from "react";
import { Link } from "react-router";
import { HowDefs, HowHero, StepSpot } from "../components/HowArt";
import { addresses } from "../config/addresses";
import { addressUrl, ETH_FAUCET, reactscanAddressUrl } from "../config/links";
import { HOLD_SECONDS, JOIN_WINDOW_SECONDS, MAX_ACTIVE_PER_MARKET, RETRY_AFTER_SECONDS } from "../config/markets";
import { useToast } from "../hooks/useToast";
import { shortAddress } from "../lib/format";
import { formatDuration } from "../lib/time";

const JOIN = formatDuration(JOIN_WINDOW_SECONDS);

const STEPS: [string, string][] = [
  ["Make a call", "Pick a market, Above or Below, a target price, a duration, Group or 1 vs 1, your side and your stake."],
  [
    "Others join",
    `For ${JOIN} anyone can join. Group: either side, any amount from 1 USDC, and you can add stake. 1 vs 1: one opponent, opposite side, same stake.`,
  ],
  ["Lock", "Joins close. If one side is empty, the wager becomes refundable and everyone gets their stake back."],
  [
    "Hold",
    `Reactive watches the price. Yes wins once the price stays past the target for ${HOLD_SECONDS} seconds in a row. A move back resets the count.`,
  ],
  ["Settle & collect", "Yes: Reactive settles it automatically. No: the deadline passes first. Winners claim on My wagers."],
];

const FAQ: [string, [string, ReactNode][]][] = [
  [
    "Basics",
    [
      ["Is this real money?", <p>No. kred runs on Base Sepolia, a test network. Stakes use test USDC, which has no value.</p>],
      [
        "What prices does kred use?",
        <p>
          Two demo sources made for this MVP: a demo price feed and a demo token pool. Their prices are set for
          testing and do not track any real market.
        </p>,
      ],
      [
        "What do I need to start?",
        <p>
          A wallet on Base Sepolia (MetaMask recommended), a little Base Sepolia ETH for gas, and test USDC. Use{" "}
          <b>Mint test USDC</b> in the header for USDC. Base Sepolia ETH comes from a{" "}
          <a href={ETH_FAUCET} target="_blank" rel="noreferrer">
            public faucet
          </a>
          .
        </p>,
      ],
      [
        'What is a "1 vs 1" versus a "Group" wager?',
        <>
          <p>
            <b>1 vs 1:</b> one opponent takes the other side with exactly your stake. You can leave it open to anyone
            or reserve it for one address.
          </p>
          <p>
            <b>Group:</b> anyone joins either side with any amount from 1 USDC, and players can add stake until lock.
          </p>
        </>,
      ],
    ],
  ],
  [
    "Settlement",
    [
      [
        'What does "hold" mean?',
        <p>
          After lock, the price has to stay past the target for {HOLD_SECONDS} seconds in a row. If it moves back, the
          count starts over. It can cross and reset many times before the deadline.
        </p>,
      ],
      [
        "Who settles the wager?",
        <>
          <p>
            <b>Reactive Network.</b> A Reactive contract watches the price, counts the hold, and when it completes,
            sends a callback that settles the wager as Yes. Nobody has to press a button.
          </p>
          <p>If the hold never completes, the deadline passes and No wins.</p>
        </>,
      ],
      [
        `Why didn't it settle the moment the hold hit ${HOLD_SECONDS}s?`,
        <p>
          Reactive checks on a regular schedule, then delivers the callback in a transaction. That adds a short delay.
          If a callback doesn't land, it retries once after about {RETRY_AFTER_SECONDS} seconds.
        </p>,
      ],
      [
        "What if the callback arrives after the deadline?",
        <p>It is ignored and No wins. Settlement only counts before the deadline.</p>,
      ],
    ],
  ],
  [
    "Money",
    [
      [
        "Do winnings arrive automatically?",
        <p>
          No. Winners press <b>Claim</b> and refunds need <b>Refund</b>, on the wager page or on My wagers. Each is one
          transaction.
        </p>,
      ],
      [
        "How is my payout calculated?",
        <p>Your stake × the whole pot ÷ the winning side's total. In a 1 vs 1, the winner takes both stakes.</p>,
      ],
      [
        "When do I get a refund?",
        <p>If one side has no players when the wager locks. Every player then gets back exactly what they put in.</p>,
      ],
      [
        "Can I cancel or withdraw before it ends?",
        <p>No. Once you create or join, your stake stays in the contract until the wager settles or becomes refundable.</p>,
      ],
      [
        "Why is a market full?",
        <p>
          Each market allows {MAX_ACTIVE_PER_MARKET} active wagers at a time. A slot frees when a wager is settled or
          finalized. Anyone can finalize an ended wager from its page.
        </p>,
      ],
    ],
  ],
];

const CONTRACTS: { name: string; chain: string; address: string; url: string }[] = [
  { name: "Kred (wagers)", chain: "Base Sepolia", address: addresses.kred, url: addressUrl(addresses.kred) },
  { name: "KredReactive", chain: "Reactive Lasna", address: addresses.reactive, url: reactscanAddressUrl(addresses.reactive) },
  { name: "Test USDC", chain: "Base Sepolia", address: addresses.usdc, url: addressUrl(addresses.usdc) },
  { name: "Demo feed (DEMO / USD)", chain: "Base Sepolia", address: addresses.feed, url: addressUrl(addresses.feed) },
  { name: "Demo pool (DEMO / USDC)", chain: "Base Sepolia", address: addresses.pair, url: addressUrl(addresses.pair) },
];

const JUMPS: [string, string][] = [
  ["steps", "Steps"],
  ["reactive", "What Reactive does"],
  ["faq", "FAQ"],
  ["contracts", "Contracts"],
];

const YesChip = () => <span className="hw-chip yes">Yes</span>;
const NoChip = () => <span className="hw-chip no">No</span>;

export function HowItWorks() {
  const toast = useToast();

  const jump = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  async function copy(address: string) {
    try {
      await navigator.clipboard.writeText(address);
      toast("Address copied");
    } catch {
      toast("Couldn't copy. Select the address instead.");
    }
  }

  return (
    <div className="wrap narrow">
      <HowDefs />

      <div className="hw-hero">
        <div>
          <h1 className="hw-title">
            How kred <span className="hw-tag">works.</span>
          </h1>
          <p className="hw-lead">
            Bet on whether a price holds past a target. Reactive Network watches it and settles the wager for you.
          </p>
        </div>
        <div className="hw-art">
          <HowHero />
        </div>
      </div>

      <nav className="hw-jump" aria-label="On this page">
        {JUMPS.map(([id, label]) => (
          <a key={id} href={`#${id}`} onClick={jump(id)}>
            {label}
          </a>
        ))}
      </nav>

      <section id="steps" className="hw-sec">
        <h2 className="hw-h2">Five steps</h2>
        <div className="hw-steps">
          {STEPS.map(([title, text], i) => (
            <div key={title} className="card flat hw-step">
              <StepSpot i={i} />
              <span className="hw-num">STEP {i + 1}</span>
              <div className="hw-step-title">{title}</div>
              <div className="hw-step-text">{text}</div>
            </div>
          ))}
        </div>

        <div className="card hw-example">
          <span className="lbl">PAYOUT EXAMPLE · GROUP</span>
          <div className="hw-ex-row">
            <span className="hw-ex-item">
              <YesChip />
              <span className="m b7">240</span>
            </span>
            <span className="hw-ex-item">
              <NoChip />
              <span className="m b7">180</span>
            </span>
            <span>
              Pot <span className="m b7">420</span>
            </span>
            <span className="hw-ex-item">
              You: <span className="m b7">100</span> on <YesChip />
            </span>
          </div>
          <div className="hw-ex-row big">
            If <YesChip /> wins: <span className="m b7">100 × 420 ÷ 240 = 175.00</span> USDC
          </div>
        </div>
      </section>

      <section id="reactive" className="hw-sec">
        <h2 className="hw-h2">What Reactive does</h2>
        <div className="hw-flow">
          <div className="card flat">
            <span className="lbl">1 · PRICE SOURCE</span>
            <div className="hw-flow-title">Base Sepolia</div>
            <div className="hw-flow-text">The demo feed or pool publishes a new price on-chain.</div>
          </div>
          <div className="hw-arr" aria-hidden="true">
            <i className="ti ti-arrow-right" />
          </div>
          <div className="card yel">
            <span className="lbl">2 · REACTIVE CONTRACT</span>
            <div className="hw-flow-title">Reactive Network</div>
            <div className="hw-flow-text">
              Sees every price update, tracks which wagers are past their target, and counts the hold.
            </div>
          </div>
          <div className="hw-arr" aria-hidden="true">
            <i className="ti ti-arrow-right" />
          </div>
          <div className="card flat">
            <span className="lbl">3 · CALLBACK</span>
            <div className="hw-flow-title">Back to Base Sepolia</div>
            <div className="hw-flow-text">When a hold completes, it calls the kred contract to settle the wager as Yes.</div>
          </div>
        </div>
        <p className="hw-note">No server or keeper bot pushes the result. The wager page shows each step.</p>
      </section>

      <section id="faq" className="hw-sec">
        <h2 className="hw-h2">
          <span className="hw-tag">FAQ</span>
        </h2>
        {FAQ.map(([group, items]) => (
          <div key={group}>
            <div className="hw-faqg">
              <span className="lbl">{group.toUpperCase()}</span>
            </div>
            {items.map(([q, a]) => (
              <details key={q} className="hw-q">
                <summary>
                  {q}
                  <i className="ti ti-plus" aria-hidden="true" />
                </summary>
                <div className="hw-ans">{a}</div>
              </details>
            ))}
          </div>
        ))}
      </section>

      <section id="contracts" className="hw-sec">
        <h2 className="hw-h2">Contracts</h2>
        <div className="card flat hw-contracts">
          {CONTRACTS.map((c) => (
            <div key={c.name} className="hw-crow">
              <span>
                <b>{c.name}</b> <span className="soft">· {c.chain}</span>
              </span>
              <span className="hw-crow-r">
                <span className="m hw-addr" title={c.address}>
                  {shortAddress(c.address)}
                </span>
                <button type="button" className="b g sm-btn" onClick={() => copy(c.address)}>
                  <i className="ti ti-copy" aria-hidden="true" />
                  Copy
                </button>
                <a className="b g sm-btn" href={c.url} target="_blank" rel="noreferrer">
                  <i className="ti ti-external-link" aria-hidden="true" />
                  Explorer
                </a>
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className="card hw-cta">
        <p className="hw-cta-title">Ready to make a call?</p>
        <div className="empty-actions left">
          <Link className="b" to="/create">
            <i className="ti ti-plus" aria-hidden="true" />
            Create wager
          </Link>
          <Link className="b g" to="/">
            Browse wagers
          </Link>
        </div>
      </div>
    </div>
  );
}
