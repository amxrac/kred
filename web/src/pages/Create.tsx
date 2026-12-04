import { useMemo, useState } from "react";
import { isAddress, parseEventLogs, parseUnits, zeroAddress, type Address } from "viem";
import { useConnection, useReadContract } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { simulateContract, writeContract } from "wagmi/actions";
import { CreatePreview } from "../components/create/CreatePreview";
import { CreateSuccess } from "../components/create/CreateSuccess";
import { CreateTimeline } from "../components/create/CreateTimeline";
import { Seg } from "../components/create/Seg";
import { WalletButton } from "../components/WalletButton";
import { addresses } from "../config/addresses";
import {
  DURATION_SECONDS,
  JOIN_WINDOW_SECONDS,
  MAX_ACTIVE_PER_MARKET,
  MIN_STAKE,
  type MarketId,
} from "../config/markets";
import { kredAbi, mockTokenAbi } from "../generated";
import { useChainTime } from "../hooks/useChainTime";
import { useMarketPrices, type MarketView } from "../hooks/useMarketPrices";
import { useMintUsdc } from "../hooks/useMintUsdc";
import { useToast } from "../hooks/useToast";
import { useTx } from "../hooks/useTx";
import { useWagers } from "../hooks/useWagers";
import { formatPrice, formatUsdc, PRICE_DECIMALS, USDC_DECIMALS } from "../lib/format";
import {
  DIRECTION,
  DURATION_LABEL,
  MODE,
  SIDE,
  STATUS,
  isBeyond,
  isOneSided,
} from "../lib/status";
import { formatDuration } from "../lib/time";
import { config } from "../wagmi";

type Field = "m" | "tgt" | "stake" | "addr" | "tx";
type Errors = Partial<Record<Field, string>>;

function parseAmount(text: string, decimals: number): bigint | undefined {
  const t = text.replace(/,/g, "").trim();
  if (!/^\d*\.?\d+$/.test(t)) return undefined;
  if ((t.split(".")[1] ?? "").length > decimals) return undefined;
  return parseUnits(t, decimals);
}

function FieldError({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="err" role="alert">
      <i className="ti ti-alert-circle" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

const isFull = (m: MarketView) => (m.activeCount ?? 0) >= MAX_ACTIVE_PER_MARKET;

export function Create() {
  const chainId = baseSepolia.id;
  const { address, isConnected } = useConnection();
  const toast = useToast();
  const now = useChainTime();
  const { markets } = useMarketPrices();
  const { wagers } = useWagers();
  const mint = useMintUsdc();
  const approveTx = useTx();
  const createTx = useTx();
  const finalizeTx = useTx();

  const [marketId, setMarketId] = useState<MarketId>(1);
  const [direction, setDirection] = useState<number>(DIRECTION.Above);
  const [target, setTarget] = useState("");
  const [duration, setDuration] = useState<number>(1);
  const [mode, setMode] = useState<number>(MODE.Group);
  const [inv, setInv] = useState<"any" | "addr">("any");
  const [invitee, setInvitee] = useState("");
  const [side, setSide] = useState<number>(SIDE.Yes);
  const [stake, setStake] = useState("100");
  const [errors, setErrors] = useState<Errors>({});
  const [created, setCreated] = useState<number>();

  const market = markets.find((m) => m.id === marketId) ?? markets[0];
  const targetValue = parseAmount(target, PRICE_DECIMALS);
  const stakeValue = parseAmount(stake, USDC_DECIMALS);
  const hasTarget = targetValue !== undefined && targetValue > 0n;
  const word = direction === DIRECTION.Above ? "above" : "below";

  const balance = useReadContract({
    address: addresses.usdc,
    abi: mockTokenAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId,
    query: { enabled: !!address },
  });
  const allowance = useReadContract({
    address: addresses.usdc,
    abi: mockTokenAbi,
    functionName: "allowance",
    args: address ? [address, addresses.kred] : undefined,
    chainId,
    query: { enabled: !!address },
  });
  const needsApproval =
    stakeValue === undefined || allowance.data === undefined || allowance.data < stakeValue;

  const lowBalance =
    balance.data !== undefined &&
    (balance.data < MIN_STAKE || (stakeValue !== undefined && stakeValue > balance.data));

  const expired = useMemo(() => {
    if (now === undefined) return [];
    return wagers
      .filter(
        (w) =>
          w.marketId === marketId &&
          w.status === STATUS.Open &&
          now >= w.lockTs &&
          (isOneSided(w) || now >= w.deadline),
      )
      .map((w) => w.id);
  }, [wagers, now, marketId]);

  const busy = approveTx.isBusy || createTx.isBusy;

  function clear(f: Field) {
    setErrors((e) => ({ ...e, [f]: undefined, tx: undefined }));
  }

  function validate(): Errors {
    const e: Errors = {};
    if (isFull(market)) e.m = "This market is full. Pick another.";
    if (!hasTarget) e.tgt = "Enter a target above 0.";
    const frac = stake.replace(/,/g, "").split(".")[1] ?? "";
    if (frac.length > USDC_DECIMALS) e.stake = "Use at most 6 decimal places.";
    else if (stakeValue === undefined) e.stake = "Enter an amount in USDC.";
    else if (stakeValue < MIN_STAKE) e.stake = "Minimum stake is 1 USDC.";
    else if (balance.data !== undefined && stakeValue > balance.data)
      e.stake = `Not enough USDC. Your balance is ${formatUsdc(balance.data)}.`;
    if (mode === MODE.OneVOne && inv === "addr") {
      const a = invitee.trim();
      if (!isAddress(a)) e.addr = "Enter a full 0x address (42 characters).";
      else if (address && a.toLowerCase() === address.toLowerCase())
        e.addr = "You can't invite yourself.";
    }
    return e;
  }

  async function submit() {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0 || !address || targetValue === undefined || stakeValue === undefined)
      return;

    if (needsApproval) {
      const r = await approveTx.run(async () => {
        const { request } = await simulateContract(config, {
          address: addresses.usdc,
          abi: mockTokenAbi,
          functionName: "approve",
          args: [addresses.kred, stakeValue],
          chainId,
        });
        return writeContract(config, request);
      });
      if (!r.ok) setErrors({ tx: r.message });
      return;
    }

    const inviteeAddr: Address =
      mode === MODE.OneVOne && inv === "addr" ? (invitee.trim() as Address) : zeroAddress;

    const r = await createTx.run(async () => {
      const { request } = await simulateContract(config, {
        address: addresses.kred,
        abi: kredAbi,
        functionName: "createWager",
        args: [marketId, direction, mode, duration, targetValue, side, stakeValue, inviteeAddr],
        chainId,
      });
      return writeContract(config, request);
    });
    if (!r.ok) {
      setErrors({ tx: r.message });
      return;
    }
    const [log] = parseEventLogs({ abi: kredAbi, logs: r.receipt.logs, eventName: "WagerCreated" });
    if (log?.topics[1]) setCreated(Number(BigInt(log.topics[1])));
    else toast("Wager created. Find it on Explore.", 5000);
  }

  async function finalizeNext() {
    const id = expired[0];
    if (id === undefined) return;
    const r = await finalizeTx.run(async () => {
      const { request } = await simulateContract(config, {
        address: addresses.kred,
        abi: kredAbi,
        functionName: "finalize",
        args: [BigInt(id)],
        chainId,
      });
      return writeContract(config, request);
    });
    toast(r.ok ? `Finalized wager #${id}.` : r.message, r.ok ? 2200 : 5000);
  }

  const buttonLabel = approveTx.isBusy ? (
    <>
      <span className="spin" aria-hidden="true" />
      {approveTx.status === "wallet" ? "Approving in wallet…" : "Approving…"}
    </>
  ) : createTx.isBusy ? (
    <>
      <span className="spin" aria-hidden="true" />
      Creating…
    </>
  ) : needsApproval ? (
    `Approve ${stakeValue !== undefined ? formatUsdc(stakeValue) : ""} USDC`
  ) : (
    "Create wager"
  );

  return (
    <div className="wrap">
      <h1 className="create-title">Make the call.</h1>
      <p className="create-sub">Set a target. Pick a side. Kred settles it when the price holds.</p>

      <div className="lay">
        <div className="form">
          <fieldset className="fs" disabled={busy}>
            <div className="form">
              <div className="f">
                <span className="lbl" id="lbl-market">MARKET</span>
                <div className="mks" role="group" aria-labelledby="lbl-market">
                  {markets.map((m) => {
                    const full = isFull(m);
                    const on = m.id === marketId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={on}
                        className={`mk${on ? " on" : ""}${full ? " full" : ""}`}
                        onClick={() => {
                          setMarketId(m.id);
                          setErrors((e) => ({
                            ...e,
                            m: full ? "This market is full. Pick another." : undefined,
                          }));
                        }}
                      >
                        <span className="tab-row">
                          <span className="m">{m.label}</span>
                          <span className="dim">Demo {m.kind}</span>
                        </span>
                        <span className="m mk-price">
                          {m.price !== undefined ? formatPrice(m.price) : "…"}
                        </span>
                        <span className="tab-open">
                          {full
                            ? `Full · ${MAX_ACTIVE_PER_MARKET}/${MAX_ACTIVE_PER_MARKET}`
                            : `${m.activeCount ?? "…"}/${MAX_ACTIVE_PER_MARKET} open`}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <FieldError text={errors.m} />
                {isFull(market) && expired.length > 0 && (
                  <button
                    type="button"
                    className="b g sm self-start"
                    disabled={finalizeTx.isBusy}
                    onClick={finalizeNext}
                  >
                    {finalizeTx.isBusy ? (
                      <>
                        <span className="spin" aria-hidden="true" />
                        Finalizing…
                      </>
                    ) : (
                      `Finalize expired wagers · ${expired.length} left`
                    )}
                  </button>
                )}
              </div>

              <div className="f">
                <span className="lbl">DIRECTION</span>
                <Seg
                  label="Direction"
                  value={direction}
                  onChange={setDirection}
                  options={[
                    { value: DIRECTION.Above, label: <><i className="ti ti-trending-up" aria-hidden="true" />Above</> },
                    { value: DIRECTION.Below, label: <><i className="ti ti-trending-down" aria-hidden="true" />Below</> },
                  ]}
                />
              </div>

              <div className="f">
                <label className="lbl" htmlFor="target">TARGET PRICE</label>
                <div className="in-wrap">
                  <span className="m in-prefix" aria-hidden="true">$</span>
                  <input
                    id="target"
                    className={`in has-prefix${errors.tgt ? " bad" : ""}`}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={market.price !== undefined ? formatPrice(market.price) : ""}
                    value={target}
                    aria-describedby="target-help"
                    onChange={(e) => {
                      setTarget(e.target.value);
                      clear("tgt");
                    }}
                  />
                </div>
                {!hasTarget && (
                  <div className="hp" id="target-help">
                    Enter the price in {market.kind === "feed" ? "USD" : "USDC"}.
                  </div>
                )}
                <FieldError text={errors.tgt} />
                {hasTarget && market.price !== undefined && isBeyond(direction, market.price, targetValue) && (
                  <div className="warn">
                    <i className="ti ti-info-circle" aria-hidden="true" />
                    <span>
                      <b>Price is already {word} this target.</b> If it stays there after the lock, Yes
                      likely wins once the hold completes.
                    </span>
                  </div>
                )}
              </div>

              <div className="f">
                <span className="lbl">DURATION AFTER LOCK</span>
                <Seg
                  label="Duration after lock"
                  value={duration}
                  onChange={setDuration}
                  options={DURATION_LABEL.map((l, i) => ({ value: i, label: l }))}
                />
                <div className="hp">
                  Joins close in <b>{formatDuration(JOIN_WINDOW_SECONDS)}</b>. Deadline is{" "}
                  <b>{formatDuration(JOIN_WINDOW_SECONDS + DURATION_SECONDS[duration])}</b> from now.
                </div>
              </div>

              <div className="f">
                <span className="lbl">MODE</span>
                <Seg
                  label="Mode"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: MODE.OneVOne, label: <><i className="ti ti-swords" aria-hidden="true" />1 vs 1</> },
                    { value: MODE.Group, label: <><i className="ti ti-users" aria-hidden="true" />Group</> },
                  ]}
                />
                {mode === MODE.OneVOne ? (
                  <div className="f sub">
                    <Seg
                      label="Who can join"
                      value={inv}
                      onChange={(v) => {
                        setInv(v);
                        clear("addr");
                      }}
                      options={[
                        { value: "any", label: "Anyone" },
                        { value: "addr", label: "Specific person" },
                      ]}
                    />
                    {inv === "addr" ? (
                      <>
                        <input
                          className={`in${errors.addr ? " bad" : ""}`}
                          placeholder="0x1f9a…c42e"
                          value={invitee}
                          aria-label="Opponent wallet address"
                          spellCheck={false}
                          autoComplete="off"
                          onChange={(e) => {
                            setInvitee(e.target.value);
                            clear("addr");
                          }}
                        />
                        <FieldError text={errors.addr} />
                        <div className="hp">
                          Ask them for their address. They can copy it from the wallet button. This
                          wager stays off the public list.
                        </div>
                      </>
                    ) : (
                      <div className="hp">Listed publicly until someone takes the seat.</div>
                    )}
                  </div>
                ) : (
                  <div className="hp">Joinable by anyone until lock. Players can add stake.</div>
                )}
              </div>

              <div className="f">
                <span className="lbl">YOUR SIDE</span>
                <Seg
                  label="Your side"
                  value={side}
                  onChange={setSide}
                  options={[
                    { value: SIDE.Yes, label: "Yes · it holds", className: "py" },
                    { value: SIDE.No, label: "No · it won't", className: "yn" },
                  ]}
                />
              </div>

              <div className="f">
                <label className="lbl" htmlFor="stake">STAKE</label>
                <div className="in-wrap">
                  <input
                    id="stake"
                    className={`in has-suffix${errors.stake ? " bad" : ""}`}
                    inputMode="decimal"
                    autoComplete="off"
                    value={stake}
                    onChange={(e) => {
                      setStake(e.target.value);
                      clear("stake");
                    }}
                  />
                  <span className="in-suffix" aria-hidden="true">USDC</span>
                </div>
                <div className="stake-row">
                  <span className="hp nm">
                    Balance <span className="m">{balance.data !== undefined ? formatUsdc(balance.data) : "…"}</span>{" "}
                    · min <span className="m">1.00</span>
                    {mode === MODE.OneVOne && " · opponent matches this"}
                  </span>
                  <span className="chips">
                    {[10, 50, 100].map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="chip"
                        onClick={() => {
                          setStake(String(q));
                          clear("stake");
                        }}
                      >
                        <span className="m">{q}</span>
                      </button>
                    ))}
                  </span>
                </div>
                <FieldError text={errors.stake} />
                {isConnected && lowBalance && (
                  <button
                    type="button"
                    className="b g sm self-start"
                    disabled={mint.isBusy}
                    onClick={mint.mint}
                  >
                    <i className="ti ti-coin" aria-hidden="true" />
                    {mint.isBusy ? "Minting…" : "Mint test USDC"}
                  </button>
                )}
              </div>
            </div>
          </fieldset>

          <div>
            {!isConnected ? (
              <WalletButton block />
            ) : created !== undefined ? (
              <CreateSuccess
                id={created}
                onAnother={() => {
                  setCreated(undefined);
                  setErrors({});
                }}
              />
            ) : (
              <>
                <div className="steps">
                  <span className={needsApproval ? "step" : "step done"}>
                    {needsApproval ? (
                      <span className="dot sm">1</span>
                    ) : (
                      <i className="ti ti-circle-check" aria-hidden="true" />
                    )}
                    Approve USDC
                  </span>
                  <span className={needsApproval ? "step done" : "step"}>
                    <span className="dot sm">2</span>
                    Create wager
                  </span>
                </div>
                <button
                  type="button"
                  className="b lg wide"
                  disabled={busy}
                  aria-busy={busy}
                  onClick={submit}
                >
                  {buttonLabel}
                </button>
                <FieldError text={errors.tx} />
              </>
            )}
          </div>
        </div>

        <div className="lay-side">
          <CreatePreview
            market={market}
            direction={direction}
            target={targetValue}
            durationIndex={duration}
            mode={mode}
            side={side}
            stake={stakeValue}
            inviteSpecific={mode === MODE.OneVOne && inv === "addr"}
            invitee={invitee}
          />
          <CreateTimeline
            market={market}
            direction={direction}
            target={targetValue}
            durationIndex={duration}
            mode={mode}
          />
        </div>
      </div>
    </div>
  );
}
