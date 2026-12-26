import { notFound } from "next/navigation";
import { PricesView, pricesMetadata } from "../../../PricesView";

/**
 * /prices?type=…&group=… (rewritten here by next.config.ts, so the public URL
 * stays the same). A path instead of a query keeps each filter cacheable;
 * "_" means the type's first group.
 */
export const revalidate = 3600;
export const metadata = pricesMetadata;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ type: string; group: string }> };

export default async function PricesFilterPage({ params }: Props) {
  const { type, group } = await params;
  if (type !== "retail" && type !== "wholesale") notFound();
  const g = decodeURIComponent(group);
  return <PricesView type={type} group={g === "_" ? undefined : g} />;
}
