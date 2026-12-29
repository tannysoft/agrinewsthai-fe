import { HOME_PRICE_ITEMS, getDITLatestPrices } from "@/lib/dit";

/**
 * Latest prices for the small widget beside each story. Served from here
 * (one cached copy, refreshed hourly) rather than inside the story page, so
 * story pages can stay cached for a day: an hourly fetch in a page makes the
 * whole page re-render hourly.
 */
export const revalidate = 3600;

export async function GET() {
  const records = await getDITLatestPrices(HOME_PRICE_ITEMS.map((i) => i.id));
  return Response.json({ records });
}
