import { useState } from "react";
import { zeroAddress } from "viem";
import { useConnection, useReadContract } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { simulateContract, writeContract } from "wagmi/actions";
import { addresses } from "../../config/addresses";
import { MIN_STAKE } from "../../config/markets";
import { kredAbi, mockTokenAbi } from "../../generated";
import type { PlayerData } from "../../hooks/useWager";
import { formatUsdc, shortAddress, USDC_DECIMALS } from "../../lib/format";
import { parseAmount } from "../../lib/parse";
import { MODE, SIDE, STATUS, type DetailPhase, type Wager } from "../../lib/status";
import { formatCountdown } from "../../lib/time";
import { config } from "../../wagmi";
import { Seg } from "../create/Seg";
import { WalletButton } from "../WalletButton";
import { TwoStep } from "./TwoStep";
import { TxButton } from "./TxButton";

type Props = {
  w: Wager;
  phase: DetailPhase;
  now: number;
  player?: PlayerData;
  initialSide: number;
};

const sideName = (s: number) => (s === SIDE.Yes ? "Yes" : "No");

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice">
      <i className="ti ti-info-circle" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

function Paid({ label, amount }: { label: string; amount: bigint }) {
  return (
    <div className="paid">
      <i className="ti ti-circle-check" aria-hidden="true" />
      {label} · <span className="m">{formatUsdc(amount)}</span> USDC
    </div>
  );
}

function Position({
  side,
  stake,
  payout,
  showPayout,
  open,
}: {
  side: number;
  stake: bigint;
  payout: bigint;
  showPayout: boolean;
  open: boolean;
}) {
  return (
    <>
      <div className="pos-head">
        <span className="lbl">YOUR POSITION</span>
        <span className={side === SIDE.Yes ? "pill side-yes" : "pill side-no"}>
          {side === SIDE.Yes ? "YES" : "NO"}
        </span>
      </div>
      <div className="pos-row">
        <span>Stake</span>
        <span className="m b7">{formatUsdc(stake)} USDC</span>
      </div>
      {showPayout && (
        <div className="pos-row">
          <span>Payout if {sideName(side)} wins</span>
          <span className="m b7">{formatUsdc(payout)}</span>
        </div>
      )}
      {showPayout && open && <div className="hp-sm">Changes until lock as players join.</div>}
    </>
  );
}

export function ActionPanel({ w, phase, now, player, initialSide }: Props) {
  const chainId = baseSepolia.id;
  const { address, isConnected } = useConnection();
  const [side, setSide] = useState<number>(initialSide);
  const [joinAmt, setJoinAmt] = useState("50");
  const [addAmt, setAddAmt] = useState("25");

  const balance = useReadContract({
    address: addresses.usdc,
    abi: mockTokenAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId,
    query: { enabled: !!address },
  });

  const id = BigInt(w.id);
  const oneVOne = w.mode === MODE.OneVOne;
  const pot = w.totalYes + w.totalNo;
  const sideTotal = (s: number) => (s === SIDE.Yes ? w.totalYes : w.totalNo);
  const mySide = player?.side ?? SIDE.None;
  const joined = mySide !== SIDE.None;
  const claimed = player?.claimed ?? false;
  const myStake = player?.stake ?? 0n;
  const myPayout = joined && sideTotal(mySide) > 0n ? (myStake * pot) / sideTotal(mySide) : 0n;

  const kredSend =
    (fn: "claim" | "refund" | "finalize") =>
    async () => {
      const { request } = await simulateContract(config, {
        address: addresses.kred,
        abi: kredAbi,
        functionName: fn,
        args: [id],
        chainId,
      });
      return writeContract(config, request);
    };

  function checkAmount(amount: bigint | undefined): string | undefined {
    if (amount === undefined) return "Enter an amount in USDC.";
    if (amount < MIN_STAKE) return "Minimum stake is 1 USDC.";
    if (balance.data !== undefined && amount > balance.data)
      return `Not enough USDC. Your balance is ${formatUsdc(balance.data)}.`;
    return undefined;
  }

  let body: React.ReactNode;

  if (phase === "open") {
    if (!isConnected) {
      body = (
        <>
          <span className="lbl">JOIN</span>
          <p className="txt">Connect a wallet to join this wager.</p>
          <WalletButton block />
        </>
      );
    } else if (!joined) {
      if (oneVOne) {
        const creatorSide = w.totalYes > 0n ? SIDE.Yes : SIDE.No;
        const takeSide = creatorSide === SIDE.Yes ? SIDE.No : SIDE.Yes;
        const stake = sideTotal(creatorSide);
        const invitedOnly =
          w.invitee !== zeroAddress && address?.toLowerCase() !== w.invitee.toLowerCase();
        body = (
          <>
            <span className="lbl">TAKE THE OTHER SIDE</span>
            {w.playerCount >= 2 ? (
              <Notice>Someone already took the other seat.</Notice>
            ) : invitedOnly ? (
              <Notice>Only the invited address can join.</Notice>
            ) : (
              <>
                <p className="txt">
                  <span className="m">{shortAddress(w.creator)}</span> is on <b>{sideName(creatorSide)}</b> with{" "}
                  <span className="m b7">{formatUsdc(stake)}</span>. You take <b>{sideName(takeSide)}</b> with the
                  same stake.
                </p>
                <div className="pos-row">
                  <span>Winner gets</span>
                  <span className="m b7">{formatUsdc(stake * 2n)} USDC</span>
                </div>
                <TwoStep
                  amount={stake}
                  actionLabel={`Take ${sideName(takeSide)} · ${formatUsdc(stake)}`}
                  validate={() => checkAmount(stake)}
                  send={async () => {
                    const { request } = await simulateContract(config, {
                      address: addresses.kred,
                      abi: kredAbi,
                      functionName: "join",
                      args: [id, takeSide, stake],
                      chainId,
                    });
                    return writeContract(config, request);
                  }}
                />
              </>
            )}
          </>
        );
      } else {
        const amount = parseAmount(joinAmt, USDC_DECIMALS);
        const est =
          amount !== undefined && amount > 0n ? (amount * (pot + amount)) / (sideTotal(side) + amount) : undefined;
        body = (
          <>
            <span className="lbl">JOIN</span>
            <Seg
              label="Side"
              value={side}
              onChange={setSide}
              options={[
                { value: SIDE.Yes, label: "Yes · it holds", className: "py" },
                { value: SIDE.No, label: "No · it won't", className: "yn" },
              ]}
            />
            <div className="in-wrap">
              <input
                className="in has-suffix"
                inputMode="decimal"
                autoComplete="off"
                aria-label="Stake amount"
                value={joinAmt}
                onChange={(e) => setJoinAmt(e.target.value)}
              />
              <span className="in-suffix" aria-hidden="true">USDC</span>
            </div>
            <div className="pos-row sm">
              <span>Payout if {sideName(side)} wins</span>
              <span className="m b7">{est !== undefined ? formatUsdc(est) : "—"}</span>
            </div>
            <TwoStep
              amount={amount}
              actionLabel={`Join ${sideName(side)}`}
              validate={() => checkAmount(amount)}
              send={async () => {
                const { request } = await simulateContract(config, {
                  address: addresses.kred,
                  abi: kredAbi,
                  functionName: "join",
                  args: [id, side, amount ?? 0n],
                  chainId,
                });
                return writeContract(config, request);
              }}
            />
          </>
        );
      }
    } else {
      const amount = parseAmount(addAmt, USDC_DECIMALS);
      body = (
        <>
          <Position side={mySide} stake={myStake} payout={myPayout} showPayout={!oneVOne} open />
          {oneVOne ? (
            <Notice>
              {w.playerCount === 1
                ? `Waiting for someone to take ${mySide === SIDE.Yes ? "No" : "Yes"}. Share the link below.`
                : `Matched. The wager locks in ${formatCountdown(w.lockTs - now)}.`}
            </Notice>
          ) : (
            <div className="sub-section">
              <span className="lbl">ADD STAKE</span>
              <div className="in-wrap">
                <input
                  className="in has-suffix"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label="Amount to add"
                  value={addAmt}
                  onChange={(e) => setAddAmt(e.target.value)}
                />
                <span className="in-suffix" aria-hidden="true">USDC</span>
              </div>
              <TwoStep
                amount={amount}
                actionLabel="Add stake"
                validate={() => checkAmount(amount)}
                send={async () => {
                  const { request } = await simulateContract(config, {
                    address: addresses.kred,
                    abi: kredAbi,
                    functionName: "increaseStake",
                    args: [id, amount ?? 0n],
                    chainId,
                  });
                  return writeContract(config, request);
                }}
              />
            </div>
          )}
        </>
      );
    }
  } else if (phase === "live" || phase === "holding" || phase === "settling") {
    body = joined ? (
      <>
        <Position side={mySide} stake={myStake} payout={myPayout} showPayout={!oneVOne} open={false} />
        <Notice>No action needed. Kred settles automatically when the hold completes, or No wins at the deadline.</Notice>
      </>
    ) : (
      <>
        <span className="lbl">JOINS CLOSED</span>
        <p className="txt">This wager is locked. You can watch it settle.</p>
      </>
    );
  } else if (phase === "deadline") {
    body = (
      <>
        <Notice>
          The deadline passed without a completed hold. <b>No wins</b> once the wager is finalized.
        </Notice>
        {joined && <Position side={mySide} stake={myStake} payout={myPayout} showPayout={!oneVOne} open={false} />}
        {mySide === SIDE.No && !claimed ? (
          <>
            <TxButton label={`Claim ${formatUsdc(myPayout)} USDC`} send={kredSend("claim")} />
            <p className="hp-sm">Claiming finalizes the wager in the same transaction.</p>
          </>
        ) : (
          <>
            <TxButton label="Finalize wager" send={kredSend("finalize")} />
            <p className="hp-sm">Anyone can finalize. It records No as the winner so No players can claim.</p>
          </>
        )}
      </>
    );
  } else if (phase === "settledYes" || phase === "settledNo") {
    const winSide = phase === "settledYes" ? SIDE.Yes : SIDE.No;
    body = (
      <>
        <span className="lbl">RESULT</span>
        <p className="result-title">{winSide === SIDE.Yes ? "Yes held." : "No wins."}</p>
        {joined && mySide === winSide ? (
          <>
            <Position side={mySide} stake={myStake} payout={myPayout} showPayout={!oneVOne} open={false} />
            {claimed ? (
              <Paid label="Paid" amount={myPayout} />
            ) : (
              <TxButton label={`Claim ${formatUsdc(myPayout)} USDC`} send={kredSend("claim")} />
            )}
          </>
        ) : joined ? (
          <>
            <Position side={mySide} stake={myStake} payout={myPayout} showPayout={false} open={false} />
            <p className="txt">No payout. Your side lost.</p>
          </>
        ) : (
          <p className="txt">
            Winners split the <span className="m b7">{formatUsdc(pot)}</span> USDC pot by stake.
          </p>
        )}
      </>
    );
  } else {
    const missing = w.totalYes === 0n ? "Yes" : "No";
    body = (
      <>
        <span className="lbl">REFUNDABLE</span>
        <p className="txt">
          Nobody joined the {missing} side before lock, so every player gets their stake back.
        </p>
        {joined ? (
          <>
            <Position side={mySide} stake={myStake} payout={0n} showPayout={false} open={false} />
            {claimed ? (
              <Paid label="Refunded" amount={myStake} />
            ) : (
              <>
                <TxButton label={`Refund ${formatUsdc(myStake)} USDC`} send={kredSend("refund")} />
                {w.status === STATUS.Open && (
                  <p className="hp-sm">Refunding marks the wager refundable first if no one has yet.</p>
                )}
              </>
            )}
          </>
        ) : w.status === STATUS.Open ? (
          <>
            <TxButton label="Mark refundable" className="b g wide" send={kredSend("finalize")} />
            <p className="hp-sm">Anyone can do this. It frees a slot in this market.</p>
          </>
        ) : (
          <p className="hp-sm">You are not in this wager.</p>
        )}
      </>
    );
  }

  return <div className="card">{body}</div>;
}
