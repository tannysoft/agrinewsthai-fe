import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";

/**
 * ISR on Workers: cached pages/data live in R2 (with a per-colo Cache API
 * layer in front), on-demand revalidation tags in D1, and time-based
 * revalidation runs through a Durable Object queue.
 * https://opennext.js.org/cloudflare/caching
 */
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, {
    mode: "long-lived",
    // The Next 16 default re-reads R2 in the background on *every* regional
    // cache hit (~9 R2 reads per page view). Not needed: the tag cache (D1) is
    // still checked on hits, so CMS revalidation still applies, and entries
    // expire from the regional cache after their `revalidate` time.
    shouldLazilyUpdateOnCacheHit: false,
  }),
  tagCache: d1NextTagCache,
  queue: doQueue,
  enableCacheInterception: true,
});
