import { useEffect, useState } from "react";
import type { PricePoint } from "./useFeedHistory";

export function usePoolHistory(
  price: bigint | undefined,
  now: number | undefined,
): PricePoint[] {
  const [points, setPoints] = useState<PricePoint[]>([]);

  useEffect(() => {
    if (price === undefined || now === undefined) return;
    setPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.price === price) return prev;
      return [...prev, { t: now, price }].slice(-200);
    });
  }, [price, now]);

  return points;
}
