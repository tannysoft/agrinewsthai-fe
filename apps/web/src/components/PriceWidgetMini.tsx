"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StaleNote } from "@/components/StaleNote";
import { HOME_PRICE_ITEMS, formatPrice, type DITPriceRecord } from "@/lib/dit";
import { PRICE_ICONS, latestPriceDate } from "./PriceWidget";

/**
 * Compact price list for narrow columns (beside an article). Loads its prices
 * from /api/prices/mini in the browser, so the cached story page around it
 * doesn't expire with the hourly prices.
 */
export function PriceWidgetMini({ limit = 6 }: { limit?: number }) {
  const items = HOME_PRICE_ITEMS.slice(0, limit);
  const [records, setRecords] = useState<(DITPriceRecord | null)[] | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/prices/mini")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { records?: (DITPriceRecord | null)[] } | null) => live && setRecords(d?.records ?? []))
      .catch(() => live && setRecords([]));
    return () => {
      live = false;
    };
  }, []);

  const updated = records ? latestPriceDate(records) : null;

  return (
    <div className="rounded-lg bg-field p-5">
      <h2 className="font-heading font-bold text-lg text-leaf">ราคาขายปลีกวันนี้</h2>
      {/* Same height before and after loading: no layout shift. */}
      <p className="mt-0.5 min-h-[1.25rem] text-[13px] text-ink-3">{updated && `ข้อมูลกรมการค้าภายใน ${updated}`}</p>

      <ul className="mt-4 divide-y divide-line" aria-busy={records === null}>
        {items.map((item) => {
          const rec = records?.[HOME_PRICE_ITEMS.indexOf(item)] ?? null;
          const Icon = PRICE_ICONS[item.icon];
          return (
            <li key={item.id} className="flex items-center gap-3 py-2.5">
              <Icon className="h-5 w-5 shrink-0 text-shoot" />
              <span className="flex-1 min-w-0 text-sm text-ink-2 line-clamp-1">{item.label}</span>
              <span className="shrink-0 text-right">
                <span className="block font-heading font-bold text-ink tabular-nums">
                  {rec ? formatPrice(rec) : "–"}
                </span>
                {rec && <span className="block text-[11px] text-ink-3">{rec.unit}</span>}
                <StaleNote rec={rec} className="mt-1 text-[10px]" />
              </span>
            </li>
          );
        })}
      </ul>

      <Link href="/prices" className="mt-3 inline-block text-sm font-semibold text-leaf hover:underline underline-offset-4">
        ดูราคาสินค้าเกษตรทั้งหมด
      </Link>
    </div>
  );
}
