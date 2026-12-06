"use client";

import { useEffect, useState } from "react";
import { getPricing } from "@/lib/billing-store";
import { DEFAULT_PRICING, type Pricing } from "@/lib/store-types";

/** config/pricing, falling back to the example prices until it loads. */
export function usePricing(): Pricing {
  const [pricing, setPricing] = useState<Pricing>(DEFAULT_PRICING);
  useEffect(() => {
    let alive = true;
    getPricing().then((p) => alive && setPricing(p));
    return () => {
      alive = false;
    };
  }, []);
  return pricing;
}
