import { rssResponse } from "@/lib/rss";

export const revalidate = 86400; // cached until the CMS clears its tags; daily as a safety net

export function GET() {
  return rssResponse();
}
