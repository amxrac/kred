import { useState } from "react";
import { Link } from "react-router";
import { useConnection } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { simulateContract, writeContract } from "wagmi/actions";
import { WalletButton } from "../components/WalletButton";
import { addresses } from "../config/addresses";
import { MARKETS } from "../config/markets";
import { kredAbi } from "../generated";
import { useChainTime } from "../hooks/useChainTime";
import { useHoldProgress } from "../hooks/useHoldProgress";
import { useMyPlayers } from "../hooks/useMyPlayers";
import { useToast } from "../hooks/useToast";
import { useTx } from "../hooks/useTx";
import { useWagers } from "../hooks/useWagers";
import type { PlayerData } from "../hooks/useWager";
import { formatPrice, formatUsdc } from "../lib/format";
import {
  DIRECTION,
  DURATION_LABEL,
  MODE,
  SIDE,
  STATUS,
  detailPhase,
  isOneSided,
  type DetailPhase,
  type Wager,
} from "../lib/status";
import { formatCountdown } from "../lib/time";
import { config } from "../wagmi";

type RowState = "won" | "refund" | "open" | "live" | "settling" | "claimed" | "lost" | "refunded";
type Row = { w: Wager; p: PlayerData; st: RowState; amount: bigint };

const NEEDS: RowState[] = ["won", "refund"];
const ACTIVE: RowState[] = ["won", "refund", "open", "live", "settling"];

function payoutFor(w: Wager, p: PlayerData, winSide: number): bigint {
  const winTotal = winSide === SIDE.Yes ? w.totalYes : w.totalNo;
  return winTotal > 0n ? (p.stake * (w.totalYes + w.totalNo)) / winTotal : 0n;
}

function toRow(w: Wager, p: PlayerData, phase: DetailPhase): Row {
  switch (phase) {
    case "settledYes":
    case "settledNo": {
      const winSide = phase === "settledYes" ? SIDE.Yes : SIDE.No;
      if (p.side !== winSide) return { w, p, st: "lost", amount: 0n };
      return { w, p, st: p.claimed ? "claimed" : "won", amount: payoutFor(w, p, winSide) };
    }
    case "deadline":
      return p.side === SIDE.No
        ? { w, p, st: "won", amount: payoutFor(w, p, SIDE.No) }
        : { w, p, st: "lost", amount: 0n };
    case "refundable":
      return { w, p, st: p.claimed ? "refunded" : "refund", amount: p.stake };
    case "open":
      return { w, p, st: "open", amount: 0n };
    case "settling":
      return { w, p, st: "settling", amount: 0n };
    default:
      return { w, p, st: "live", amount: 0n };
  }
}

const groupOf = (st: RowState) => (NEEDS.includes(st) ? 0 : st === "settling" ? 2 : 1);
const GROUP_NAMES = ["NEEDS YOUR ACTION", "LIVE", "SETTLING"];

function StatusPill({ st }: { st: RowState }) {
  const faded = st === "lost" || st === "refunded";
  return (
    <span className={faded ? "pill dim" : "pill"}>
      {st === "live" && <span className="live-dot" aria-hidden="true" />}
      {st === "settling" && <span className="spin sm" aria-hidden="true" />}
      {
        {
          won: "WON",
          claimed: "WON",
          refund: "REFUNDABLE",
          open: "OPEN",
          live: "LIVE",
          settling: "SETTLING",
          lost: "LOST",
          refunded: "REFUNDED",
        }[st]
      }
    </span>
  );
}

export function MyWagers() {
  const chainId = baseSepolia.id;
  const { isConnected } = useConnection();
  const toast = useToast();
  const now = useChainTime();
  const all = useWagers();
  const ids = all.wagers.map((w) => w.id);
  const mine = useMyPlayers(ids);
  const tx = useTx();
  const [busyId, setBusyId] = useState<number>();
  const [tab, setTab] = useState<"active" | "past">("active");

  const watchIds =
    now === undefined
      ? []
      : all.wagers
          .filter(
            (w) =>
              mine.players.has(w.id) &&
              w.status === STATUS.Open &&
              now >= w.lockTs &&
              now < w.deadline &&
              !isOneSided(w),
          )
          .map((w) => w.id);
  const hold = useHoldProgress(watchIds);

  const rows: Row[] =
    now === undefined
      ? []
      : all.wagers.flatMap((w) => {
          const p = mine.players.get(w.id);
          if (!p) return [];
          return [toRow(w, p, detailPhase(w, now, hold.data?.get(w.id)))];
        });

  const active = rows.filter((r) => ACTIVE.includes(r.st)).sort((a, b) => groupOf(a.st) - groupOf(b.st));
  const past = rows.filter((r) => !ACTIVE.includes(r.st));
  const shown = tab === "active" ? active : past;

  const toCollect = rows.filter((r) => NEEDS.includes(r.st));
  const inPlay = rows.filter((r) => r.st === "open" || r.st === "live" || r.st === "settling");
  const wins = rows.filter((r) => r.st === "won" || r.st === "claimed").length;
  const losses = rows.filter((r) => r.st === "lost").length;
  const sum = (list: Row[], pick: (r: Row) => bigint) => list.reduce((a, r) => a + pick(r), 0n);

  const loading = all.isLoading || mine.isLoading || now === undefined;
  const failed = all.isError || mine.isError;

  async function collect(r: Row) {
    if (busyId !== undefined) return;
    setBusyId(r.w.id);
    const id = BigInt(r.w.id);
    const refund = r.st === "refund";
    const res = await tx.run(async () => {
      if (refund) {
        const { request } = await simulateContract(config, {
          address: addresses.kred,
          abi: kredAbi,
          functionName: "refund",
          args: [id],
          chainId,
        });
        return writeContract(config, request);
      }
      const { request } = await simulateContract(config, {
        address: addresses.kred,
        abi: kredAbi,
        functionName: "claim",
        args: [id],
        chainId,
      });
      return writeContract(config, request);
    });
    setBusyId(undefined);
    toast(
      res.ok ? `${refund ? "Refunded" : "Claimed"} ${formatUsdc(r.amount)} USDC` : res.message,
      res.ok ? 2200 : 5000,
    );
  }

  function action(r: Row) {
    if (busyId === r.w.id) {
      return (
        <span className="act-txt" role="status">
          <span className="spin" aria-hidden="true" />
          {tx.status === "wallet" ? "Confirm in wallet…" : "Confirming…"}
        </span>
      );
    }
    switch (r.st) {
      case "won":
      case "refund":
        return (
          <button type="button" className="b" disabled={busyId !== undefined} onClick={() => collect(r)}>
            {r.st === "won" ? "Claim" : "Refund"} <span className="m">{formatUsdc(r.amount)}</span>
          </button>
        );
      case "claimed":
      case "refunded":
        return (
          <span className="act-txt">
            <i className="ti ti-circle-check" aria-hidden="true" />
            {r.st === "claimed" ? "Paid" : "Refunded"} <span className="m">{formatUsdc(r.amount)}</span>
          </span>
        );
      case "lost":
        return <span className="act-txt dim">No payout</span>;
      case "live":
        return (
          <span className="act-txt plain">
            Ends in <span className="m b7">{formatCountdown(r.w.deadline - (now ?? 0))}</span>
          </span>
        );
      case "open":
        return (
          <span className="act-txt plain">
            Locks in <span className="m b7">{formatCountdown(r.w.lockTs - (now ?? 0))}</span>
          </span>
        );
      default:
        return <span className="act-txt" />;
    }
  }

  function row(r: Row) {
    const { w, p } = r;
    const market = MARKETS.find((m) => m.id === w.marketId);
    const yes = p.side === SIDE.Yes;
    return (
      <div key={w.id} className={NEEDS.includes(r.st) ? "er need" : "er"}>
        <Link className="ol" to={`/wager/${w.id}`} aria-label={`Open wager #${w.id}`}>
          <span className="row-title">
            <span className="m">{market ? market.label.replace(/ /g, "") : `Market ${w.marketId}`}</span>{" "}
            {w.direction === DIRECTION.Above ? "above" : "below"}{" "}
            <span className="m">${formatPrice(w.target)}</span>
          </span>
          <span className="row-meta">
            #{w.id} · {w.mode === MODE.OneVOne ? "1 vs 1" : "Group"} · {DURATION_LABEL[w.duration] ?? ""}
          </span>
        </Link>
        <div>
          <span className={yes ? "pill side-yes" : "pill side-no"}>
            {yes ? "YES" : "NO"} · <span className="m">{formatUsdc(p.stake)}</span>
          </span>
        </div>
        <div>
          <StatusPill st={r.st} />
        </div>
        <div className="act">
          {action(r)}
          <i className="ti ti-chevron-right act-chev" aria-hidden="true" />
        </div>
      </div>
    );
  }

  let body: React.ReactNode;
  if (!isConnected) {
    body = (
      <div className="card empty solid">
        <i className="ti ti-wallet empty-ic" aria-hidden="true" />
        <p className="empty-title">Connect to see your wagers.</p>
        <p className="empty-sub">Wagers are tied to your wallet.</p>
        <WalletButton />
      </div>
    );
  } else if (failed) {
    body = (
      <div className="card err">
        <div className="err-head">
          <i className="ti ti-alert-circle" aria-hidden="true" />
          <span className="lbl">COULDN'T LOAD</span>
        </div>
        <p className="err-title">Your wagers didn't load.</p>
        <p className="err-sub">
          Your stakes and winnings stay in the contract. Check your connection and try again.
        </p>
        <button
          type="button"
          className="b"
          onClick={() => {
            all.refetch();
            mine.refetch();
          }}
        >
          <i className="ti ti-refresh" aria-hidden="true" />
          Try again
        </button>
      </div>
    );
  } else if (loading) {
    body = (
      <div aria-busy="true">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="sk row-sk" />
        ))}
      </div>
    );
  } else if (shown.length === 0) {
    body = (
      <div className="card empty">
        <i className="ti ti-ticket empty-ic" aria-hidden="true" />
        <p className="empty-title">{tab === "active" ? "No wagers in play." : "Nothing here yet."}</p>
        <p className="empty-sub">
          {tab === "active"
            ? "Join one on Explore or make your own call."
            : "Finished wagers land here."}
        </p>
        <div className="empty-actions">
          <Link className="b" to="/">
            Go to Explore
          </Link>
          <Link className="b g" to="/create">
            Create wager
          </Link>
        </div>
      </div>
    );
  } else {
    const items: React.ReactNode[] = [];
    if (tab === "active") {
      let g = -1;
      shown.forEach((r) => {
        const n = groupOf(r.st);
        if (n !== g) {
          g = n;
          items.push(
            <div key={`g${n}`} className="gh">
              <span className="lbl">{GROUP_NAMES[n]}</span>
              <span className="m gh-n">{shown.filter((x) => groupOf(x.st) === n).length}</span>
              <span className="gh-line" />
            </div>,
          );
        }
        items.push(row(r));
      });
    } else {
      shown.forEach((r) => items.push(row(r)));
    }
    body = (
      <>
        <div className="thd dn lbl soft">
          <span>WAGER</span>
          <span>YOUR SIDE</span>
          <span>STATUS</span>
          <span className="thd-r">ACTION</span>
        </div>
        {items}
      </>
    );
  }

  const ready = isConnected && !loading && !failed;

  return (
    <div className="wrap">
      <div className="mw-head">
        <div>
          <h1 className="mw-title">Your wagers.</h1>
          <p className="mw-sub">Winnings and refunds wait for you. Collect them here.</p>
        </div>
        <div className="seg" role="tablist">
          {(["active", "past"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "sg on" : "sg"}
              onClick={() => setTab(t)}
            >
              {t === "active" ? "Active" : "Past"}
              {ready && <span className="m count">{t === "active" ? active.length : past.length}</span>}
            </button>
          ))}
        </div>
      </div>

      {ready && (
        <div className="sum">
          <div className="card flat sum-card">
            <span className="lbl soft">TO COLLECT</span>
            <span className="m sum-val">
              {formatUsdc(sum(toCollect, (r) => r.amount))} <span className="sum-unit">USDC</span>
            </span>
            <span className="sum-sub">
              {toCollect.length} wager{toCollect.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="card flat sum-card">
            <span className="lbl soft">IN PLAY</span>
            <span className="m sum-val">
              {formatUsdc(sum(inPlay, (r) => r.p.stake))} <span className="sum-unit">USDC</span>
            </span>
            <span className="sum-sub">
              {inPlay.length} wager{inPlay.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="card flat sum-card">
            <span className="lbl soft">RECORD</span>
            <span className="m sum-val">
              {wins} WON · {losses} LOST
            </span>
            <span className="sum-sub">Refunds excluded</span>
          </div>
        </div>
      )}

      {body}
    </div>
  );
}
