/**
 * Helpers that read `x-wp-total` / `x-wp-totalpages` headers from the WP
 * REST API without pulling the full response bodies. Used by the sitemap
 * generators to know how many sub-sitemap chunks to produce.
 */

// CMS errors throw: a 0 here would cache a sitemap with its pages missing.
import { USE_PAYLOAD, WP_API } from "./wp";
import { countPosts, countTags } from "./payload";

export async function getTotalPostCount(): Promise<number> {
  if (USE_PAYLOAD) return countPosts();
  try {
    const res = await fetch(`${WP_API}/posts?per_page=1&_fields=id`, {
      next: { revalidate: 3600, tags: ["wp-post-count"] },
    });
    if (!res.ok) return 0;
    const total = Number(res.headers.get("x-wp-total") ?? "0");
    return Number.isFinite(total) ? total : 0;
  } catch {
    return 0;
  }
}

export async function getTotalTagCount(): Promise<number> {
  if (USE_PAYLOAD) return countTags();
  try {
    const res = await fetch(
      `${WP_API}/tags?per_page=1&hide_empty=true&_fields=id`,
      { next: { revalidate: 3600, tags: ["wp-tag-count"] } }
    );
    if (!res.ok) return 0;
    const total = Number(res.headers.get("x-wp-total") ?? "0");
    return Number.isFinite(total) ? total : 0;
  } catch {
    return 0;
  }
}
