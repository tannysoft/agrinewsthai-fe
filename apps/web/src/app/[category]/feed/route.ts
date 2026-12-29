import { rssResponse } from "@/lib/rss";

export const revalidate = 86400; // cached until the CMS clears its tags; daily as a safety net
// No paths at build time: each one renders on its first visit and is then
// cached (ISR) for `revalidate` seconds. Without this, every request renders.
export function generateStaticParams() {
  return [];
}

export async function GET(_req: Request, { params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  return rssResponse(category);
}
