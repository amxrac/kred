import { useEffect, useState } from "react";
import { useBlock } from "wagmi";
import { baseSepolia } from "wagmi/chains";

export function useChainTime(): number | undefined {
  const block = useBlock({ chainId: baseSepolia.id });
  const [offset, setOffset] = useState<number>();
  const [local, setLocal] = useState(() => Date.now() / 1000);

  useEffect(() => {
    if (block.data) setOffset(Number(block.data.timestamp) - Date.now() / 1000);
  }, [block.data]);

  useEffect(() => {
    const id = window.setInterval(() => setLocal(Date.now() / 1000), 1000);
    return () => window.clearInterval(id);
  }, []);

  return offset === undefined ? undefined : Math.floor(local + offset);
}
