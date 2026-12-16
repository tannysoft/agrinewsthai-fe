import { staleNote, type DITPriceRecord } from "@/lib/dit";

/** "นอกฤดู · ราคาล่าสุด 2 ต.ค. 69" under a price that isn't today's; nothing for current prices. */
export function StaleNote({ rec, className = "" }: { rec: DITPriceRecord | null | undefined; className?: string }) {
  const note = staleNote(rec);
  if (!note) return null;
  return (
    <span
      className={`inline-block w-fit rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold leading-snug text-ink-2 ring-1 ring-line ${className}`.trim()}
    >
      {note}
    </span>
  );
}
