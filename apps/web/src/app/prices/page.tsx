import { PricesView, pricesMetadata } from "./PricesView";

export const revalidate = 3600; // refresh hourly
export const metadata = pricesMetadata;

/** Default view (retail, first group). Other filters: see ./view/[type]/[group]. */
export default function PricesPage() {
  return <PricesView />;
}
