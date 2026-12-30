/**
 * Payload CMS data source. Reads the CMS REST API and returns the same
 * WordPress-shaped objects the pages already use (WPPost, WPCategory…), so
 * switching CMS_SOURCE between "wordpress" and "payload" needs no page
 * changes. Cache tags match the ones the CMS sends to /api/revalidate.
 */
import { stringify } from "qs-esm";
import type { WPAuthor, WPCategory, WPMedia, WPPage, WPPost, WPTag, WPTerm } from "./wp";

export const CMS_URL = (process.env.CMS_URL || "http://localhost:3001").replace(/\/$/, "");
const SITE = "https://www.agrinewsthai.com";

type Where = Record<string, unknown>;

type PMedia = {
  id: number;
  url?: string | null;
  filename?: string | null;
  alt?: string | null;
  width?: number | null;
  height?: number | null;
  /** Resized copies (packages/shared/src/image-sizes.ts); null until generated, and for GIF/SVG. */
  sizes?: Record<string, { url: string; width: number; height: number | null }> | null;
};
type PTerm = { id: number; name: string; slug: string; description?: string | null; postCount?: number | null; parent?: number | PTerm | null };
type PUser = { id: number; name: string; slug: string; bio?: string | null; avatar?: PMedia | number | null };
type PSeo = {
  title?: string | null;
  description?: string | null;
  image?: PMedia | number | null;
  focusKeyword?: string | null;
  canonical?: string | null;
  noindex?: boolean | null;
  nofollow?: boolean | null;
};
export type PPost = {
  id: number;
  title: string;
  slug?: string | null;
  excerpt?: string | null;
  contentHtml?: string | null;
  featuredImage?: PMedia | number | null;
  categories?: (PTerm | number)[] | null;
  primaryCategory?: PTerm | number | null;
  tags?: (PTerm | number)[] | null;
  author?: PUser | number | null;
  publishedAt?: string | null;
  updatedAt: string;
  sticky?: boolean | null;
  meta?: PSeo | null;
};
type PPage = { id: number; slug: string; title: string; contentHtml?: string | null; updatedAt: string; meta?: PSeo | null };

type FindResult<T> = { docs: T[]; totalDocs: number; totalPages: number; page: number };

/** WordPress-shaped post that also carries the CMS SEO fields. */
export type CMSPost = WPPost & { _seo?: PSeo | null };

const LIST_SELECT = {
  title: true,
  slug: true,
  excerpt: true,
  featuredImage: true,
  categories: true,
  primaryCategory: true,
  tags: true,
  author: true,
  publishedAt: true,
  updatedAt: true,
  sticky: true,
};

const POPULATE = {
  // prefix + mimeType: the CMS builds `url` and `sizes` from them.
  media: { url: true, filename: true, prefix: true, mimeType: true, alt: true, width: true, height: true, sizes: true, sizesReady: true },
  categories: { name: true, slug: true },
  tags: { name: true, slug: true, postCount: true },
  users: { name: true, slug: true },
};

/**
 * Cache tags. Pages stay cached until the CMS clears one of their tags
 * (apps/cms/src/hooks/revalidate.ts), so the time limits below are only a
 * daily safety net. A short limit on any one fetch would make its whole page
 * re-render (and rewrite its cache) that often.
 */
export const DAY = 86400;
/** Story lists with no category, tag or author filter (home, feeds, sitemaps). */
const ALL_POSTS_TAG = "posts";
/** Cleared when a story is scheduled, rescheduled or comes due (cron in worker.ts). */
export const SCHEDULE_TAG = "schedule";
/** Boxes beside a story (latest, related): refreshed daily, not on every story save. */
const SIDEBAR_TAG = "posts-sidebar";
/** Tag lists and the tag sitemap: refreshed daily (new tags are created all the time). */
const TAG_LISTS_TAG = "tag-lists";
/** On every CMS fetch: "ล้างแคชทั้งเว็บ" in the CMS dashboard clears this one tag. */
const ALL_CMS_TAG = "cms";

async function cms<T>(path: string, query: Record<string, unknown>, tags: string[], revalidate = DAY): Promise<T | null> {
  const qs = stringify(query, { addQueryPrefix: true, encode: true });
  const url = `${CMS_URL}/api${path}${qs}`;
  // Under load (builds, heavy full-text LIKE) a request can drop or 5xx: retry twice.
  let res: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 500 * attempt));
    try {
      res = await fetch(url, { next: { revalidate, tags: [...tags, ALL_CMS_TAG] } });
      if (res.status < 500) break;
    } catch (err) {
      if (attempt === 2) throw err;
    }
  }
  if (!res) throw new Error(`CMS unreachable: ${path}${qs}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`CMS ${res.status}: ${path}${qs}`);
  return (await res.json()) as T;
}

// ---------- mapping to WordPress shapes ----------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** WordPress `date` is Bangkok wall time without a zone; `date_gmt` is UTC without a zone. */
const bangkok = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 19);
const utc = (iso: string) => new Date(iso).toISOString().slice(0, 19);
const obj = <T>(v: T | number | null | undefined): T | null => (v && typeof v === "object" ? v : null);
const idOf = (v: { id: number } | number | null | undefined) => (typeof v === "number" ? v : (v?.id ?? 0));

export function absoluteMediaUrl(url?: string | null) {
  if (!url) return "";
  return url.startsWith("http") ? url : `${CMS_URL}${url}`;
}

function toMedia(m: PMedia): WPMedia {
  return {
    id: m.id,
    source_url: absoluteMediaUrl(m.url),
    alt_text: m.alt ?? "",
    media_details: {
      width: m.width ?? undefined,
      height: m.height ?? undefined,
      sizes: Object.fromEntries(
        Object.entries(m.sizes ?? {}).map(([name, c]) => [
          name,
          { source_url: absoluteMediaUrl(c.url), width: c.width, height: c.height ?? Math.round(((m.height ?? 675) * c.width) / (m.width ?? 1200)) },
        ])
      ),
    },
  };
}

const term = (t: PTerm, taxonomy: "category" | "post_tag"): WPTerm => ({
  id: t.id,
  name: t.name,
  slug: t.slug,
  taxonomy,
  link: taxonomy === "category" ? `${SITE}/${t.slug}` : `${SITE}/tag/${t.slug}`,
  count: t.postCount ?? undefined,
});

export function toWPPost(p: PPost): CMSPost {
  const primary = obj(p.primaryCategory);
  const cats = (p.categories ?? []).map((c) => obj(c)).filter((c): c is PTerm => Boolean(c));
  // Primary category first: getPrimaryCategory() takes the first one.
  const orderedCats = primary ? [primary, ...cats.filter((c) => c.id !== primary.id)] : cats;
  const tags = (p.tags ?? []).map((t) => obj(t)).filter((t): t is PTerm => Boolean(t));
  const author = obj(p.author);
  const image = obj(p.featuredImage);
  const published = p.publishedAt ?? p.updatedAt;
  const catSlug = orderedCats.find((c) => c.slug !== "slide")?.slug ?? orderedCats[0]?.slug ?? "news";

  const authorOut: WPAuthor | null = author ? { id: author.id, name: author.name, slug: author.slug } : null;

  return {
    id: p.id,
    date: bangkok(published),
    date_gmt: utc(published),
    modified: bangkok(p.updatedAt),
    modified_gmt: utc(p.updatedAt),
    slug: p.slug ?? String(p.id),
    link: `${SITE}/${catSlug}/${p.id}`,
    title: { rendered: esc(p.title) },
    excerpt: { rendered: p.excerpt ? `<p>${esc(p.excerpt)}</p>` : "" },
    content: { rendered: p.contentHtml ?? "" },
    author: idOf(p.author),
    featured_media: idOf(p.featuredImage),
    categories: orderedCats.map((c) => c.id),
    tags: tags.map((t) => t.id),
    _embedded: {
      "wp:featuredmedia": image ? [toMedia(image)] : undefined,
      author: authorOut ? [authorOut] : undefined,
      "wp:term": [orderedCats.map((c) => term(c, "category")), tags.map((t) => term(t, "post_tag"))],
    },
    _seo: p.meta ?? null,
  };
}

// ---------- queries ----------

/**
 * Hides scheduled stories (published, with a future publishedAt) without
 * putting the clock in the query: a time in the URL gave every list a new
 * fetch-cache key every few minutes (a CMS query and an R2 write each time).
 *
 * The filter is "before the next scheduled story", so a list's URL only
 * changes when a scheduled story comes due, and with nothing scheduled there
 * is no filter at all. The schedule itself is one small query, cached until
 * the CMS or the cron clears SCHEDULE_TAG; its URL changes once a day.
 */
async function publishedNow(): Promise<Where | null> {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const res = await cms<FindResult<{ publishedAt?: string | null }>>(
    "/posts",
    {
      where: { publishedAt: { greater_than: today.toISOString() } },
      sort: "-publishedAt",
      limit: 100,
      pagination: false,
      depth: 0,
      select: { publishedAt: true },
    },
    [SCHEDULE_TAG]
  ).catch(() => null);
  const now = Date.now();
  const next = (res?.docs ?? [])
    .map((d) => (d.publishedAt ? Date.parse(d.publishedAt) : NaN))
    .filter((t) => t > now)
    .reduce((a, b) => Math.min(a, b), Infinity);
  // Schedule unknown (CMS error): fall back to the clock, to the minute.
  if (!res) return { publishedAt: { less_than_equal: new Date(Math.ceil(now / 60_000) * 60_000).toISOString() } };
  return Number.isFinite(next) ? { publishedAt: { less_than: new Date(next).toISOString() } } : null;
}

const SORT: Record<string, string> = { date: "publishedAt", modified: "updatedAt", title: "title", relevance: "publishedAt" };

export type PostQuery = {
  page?: number;
  perPage?: number;
  categories?: number | number[];
  categoriesExclude?: number[];
  /** Stories filed under this category first, not just listed in it. */
  primaryCategory?: number;
  exclude?: number | number[];
  include?: number[];
  search?: string;
  /** Also search story bodies (slow full scan): the search page only. */
  searchBody?: boolean;
  slug?: string;
  tagId?: number;
  authorId?: number;
  orderby?: "date" | "modified" | "relevance" | "title";
  order?: "asc" | "desc";
  sticky?: boolean;
  after?: string;
  offset?: number;
  /** Fewer fields for sitemaps and counters. */
  minimal?: boolean;
  /**
   * How to get `total`: "count" runs one cached count per list (archives
   * with page numbers), a number is used as is (tag.postCount). Left out,
   * there is no count at all — counting a big tag or category list reads
   * ~200k rows, and crawlers once overloaded D1 with them.
   */
  total?: "count" | number;
  /**
   * A box beside another page (latest, related): one shared copy per query,
   * refreshed daily rather than on every story save, so caching a story page
   * doesn't depend on the rest of the site. Page 1 only; ignores `exclude`
   * and `total` (callers drop the current story themselves).
   */
  sidebar?: boolean;
};

const list = (v?: number | number[]) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/**
 * Cache tags of a list: the CMS clears cat-posts-{id}, tag-posts-{id} and
 * author-posts-{id} for the categories, tags and author of a saved story, so a
 * save only re-renders the lists that story is in. Lists without one of those
 * filters use "posts".
 */
function listTags(q: PostQuery): string[] {
  if (q.sidebar) return [SIDEBAR_TAG];
  const tags = [
    ...list(q.categories).map((id) => `cat-posts-${id}`),
    ...(q.tagId ? [`tag-posts-${q.tagId}`] : []),
    ...(q.authorId ? [`author-posts-${q.authorId}`] : []),
  ];
  return tags.length ? tags : [ALL_POSTS_TAG];
}

/** Scheduled stories a sidebar may fetch before they are due (it filters them in code). */
const SIDEBAR_SLACK = 10;
const isDue = (p: { publishedAt?: string | null }, now = Date.now()) => !p.publishedAt || Date.parse(p.publishedAt) <= now;

export async function findPosts(q: PostQuery) {
  // Sidebars skip the schedule lookup (and its tag) and drop future stories in code.
  const published = q.sidebar ? null : await publishedNow();
  const and: Where[] = published ? [published] : [];
  if (list(q.categories).length) and.push({ categories: { in: list(q.categories) } });
  // Exclusion on a has-many field matches posts with *any other* category, so
  // exclude by the (single) primary category instead.
  if (q.primaryCategory) and.push({ primaryCategory: { equals: q.primaryCategory } });
  if (q.categoriesExclude?.length) and.push({ primaryCategory: { not_in: q.categoriesExclude } });
  if (!q.sidebar && list(q.exclude).length) and.push({ id: { not_in: list(q.exclude) } });
  if (q.include?.length) and.push({ id: { in: q.include } });
  if (q.slug) and.push({ slug: { equals: safeDecode(q.slug) } });
  if (q.tagId) and.push({ tags: { in: [q.tagId] } });
  if (q.authorId) and.push({ author: { equals: q.authorId } });
  if (q.sticky !== undefined) and.push({ sticky: { equals: q.sticky } });
  // WordPress-style `after` has no zone and means UTC.
  if (q.after) and.push({ publishedAt: { greater_than: new Date(/Z$|[+-]\d\d:\d\d$/.test(q.after) ? q.after : `${q.after}Z`).toISOString() } });
  // Headline and standfirst; the search page adds the body like WordPress.
  // The body is a plain scan of 15k stories' HTML (~1 s on D1), and many at
  // once queue up the whole database, so related-news boxes skip it.
  if (q.search) {
    const or: Where[] = [{ title: { like: q.search } }, { excerpt: { like: q.search } }];
    if (q.searchBody) or.push({ contentHtml: { like: q.search } });
    and.push({ or });
  }

  const perPage = q.perPage ?? 10;
  const sort = `${q.order === "asc" ? "" : "-"}${SORT[q.orderby ?? "date"]}`;
  const tags = listTags(q);
  const fetchPage = (page: number) =>
    cms<FindResult<PPost>>(
      "/posts",
      {
        where: { and },
        limit: q.sidebar ? perPage + SIDEBAR_SLACK : perPage,
        page,
        pagination: false,
        sort,
        depth: q.minimal ? 0 : 1,
        select: q.minimal ? { categories: true, primaryCategory: true, title: true, publishedAt: true, updatedAt: true } : LIST_SELECT,
        ...(q.minimal ? {} : { populate: POPULATE }),
      },
      tags
    );

  // REST has no offset. Read the (at most two) pages of `perPage` that cover
  // [offset, offset + perPage) — never one big page: the CMS caps queries
  // filtered by a relation at 100 rows (D1's bound-parameter limit).
  let docs: PPost[];
  const counting = q.total === "count" && !q.sidebar ? countList(and, tags) : null;
  if (q.sidebar) {
    const now = Date.now();
    docs = ((await fetchPage(1))?.docs ?? []).filter((d) => isDue(d, now)).slice(0, perPage);
  } else if (q.offset) {
    const first = Math.floor(q.offset / perPage) + 1;
    const skip = q.offset % perPage;
    const pages = await Promise.all(skip ? [fetchPage(first), fetchPage(first + 1)] : [fetchPage(first)]);
    docs = pages.flatMap((r) => r?.docs ?? []).slice(skip, skip + perPage);
  } else {
    docs = (await fetchPage(q.page ?? 1))?.docs ?? [];
  }
  const total = counting ? await counting : typeof q.total === "number" ? q.total : docs.length;
  return {
    data: docs.map((d) => (q.minimal ? toMinimalPost(d) : toWPPost(d))),
    total,
    totalPages: Math.ceil(total / perPage),
  };
}

/** Tags on more stories than this say little about what a story is about. */
const RELATED_MAX_TAG_POSTS = 150;
const RELATED_LIMIT = 30;
/** Headline phrases used as tags: they match stories on unrelated subjects. */
const GENERIC_TAG = /^(รู้หรือไม่|(ทำความ)?รู้จัก.*|คนรู้จักน้อย|ต่างกัน.*|เช็[กค](เลย|ด่วน)?|ของดี|มั่นคง|ฟัก|เปิดตัว|คืออะไร|ทำอย่างไร|ข่าวดี|ด่วน|ล่าสุด|วันนี้)$/;

/**
 * Stories about the same thing: they share this story's rarest tags (a fish,
 * a crop, a person), the rarest counting most. One query per story, kept for
 * a week. May return fewer than `count`; the caller fills up from the category.
 */
export async function findRelatedPosts(post: WPPost, count: number): Promise<CMSPost[]> {
  const rare = (post._embedded?.["wp:term"]?.flat() ?? [])
    .filter((t) => t.taxonomy === "post_tag" && !GENERIC_TAG.test(t.name.trim()) && (t.count ?? 0) >= 2 && t.count! <= RELATED_MAX_TAG_POSTS)
    .sort((a, b) => a.count! - b.count! || a.id - b.id);
  // Rarest first, only as many as one query returns in full: a common tag's
  // recent stories would push out the older, closer ones.
  const used: typeof rare = [];
  let sum = 0;
  for (const t of rare) {
    if (used.length && sum + t.count! > RELATED_LIMIT) break;
    used.push(t);
    sum += t.count!;
  }
  if (!used.length) return [];
  const res = await cms<FindResult<PPost>>(
    "/posts",
    {
      where: { tags: { in: used.map((t) => t.id) } },
      limit: RELATED_LIMIT,
      pagination: false,
      sort: "-publishedAt",
      depth: 1,
      select: LIST_SELECT,
      populate: POPULATE,
    },
    [SIDEBAR_TAG],
    7 * DAY
  );
  const weight = new Map(used.map((t) => [t.id, 1 / t.count!]));
  const score = (p: CMSPost) => p.tags.reduce((s, id) => s + (weight.get(id) ?? 0), 0);
  // Array.sort is stable: equal scores stay newest first.
  return (res?.docs ?? [])
    .filter((d) => d.id !== post.id && isDue(d))
    .map(toWPPost)
    // Old stories are sometimes published again under the same headline.
    .filter((p) => p.title.rendered.trim() !== post.title.rendered.trim())
    .sort((a, b) => score(b) - score(a))
    .slice(0, count);
}

/** Cache tag of category counts (menu order): time-based only (the CMS never sends it). */
const COUNT_TAG = "post-counts";

/**
 * Number of stories matching a list's filter; one cached count per list,
 * whatever page is asked for. Shares the list's tags, so only a save in that
 * category or by that author recounts it (each recount reads ~180k rows).
 */
async function countList(and: Where[], tags: string[]): Promise<number> {
  const res = await cms<{ totalDocs: number }>("/posts/count", { where: { and } }, tags);
  return res?.totalDocs ?? 0;
}

/** Sitemap rows: categories are ids only (primary first). */
function toMinimalPost(p: PPost): CMSPost {
  const primary = idOf(p.primaryCategory);
  const cats = (p.categories ?? []).map((c) => idOf(c as PTerm | number));
  const published = p.publishedAt ?? p.updatedAt;
  return {
    id: p.id,
    date: bangkok(published),
    date_gmt: utc(published),
    modified: bangkok(p.updatedAt),
    modified_gmt: utc(p.updatedAt),
    slug: "",
    link: "",
    title: { rendered: esc(p.title) },
    excerpt: { rendered: "" },
    content: { rendered: "" },
    author: 0,
    featured_media: 0,
    categories: primary ? [primary, ...cats.filter((c) => c !== primary)] : cats,
    tags: [],
  };
}

export async function findPostById(id: number): Promise<CMSPost | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const res = await cms<FindResult<PPost>>(
    "/posts",
    {
      where: { id: { equals: id } },
      limit: 1,
      pagination: false,
      depth: 1,
      select: { ...LIST_SELECT, contentHtml: true, meta: true },
      populate: POPULATE,
    },
    // Only this story's tag: other stories' saves leave its page cached.
    // A CMS error must throw: null means "no such story", and that 404 is cached.
    [`post-${id}`]
  );
  const doc = res?.docs[0];
  // Scheduled and not yet due: 404 (not cached) until its time.
  return doc && isDue(doc) ? toWPPost(doc) : null;
}

/**
 * Latest saved version of a story, drafts included, for editor previews.
 * Uses an API key of a CMS user and is never cached.
 */
export async function findDraftPost(id: number): Promise<CMSPost | null> {
  const key = process.env.CMS_PREVIEW_API_KEY;
  if (!key || !Number.isInteger(id)) return null;
  const qs = stringify({ draft: true, depth: 1, populate: POPULATE }, { addQueryPrefix: true, encode: true });
  const res = await fetch(`${CMS_URL}/api/posts/${id}${qs}`, {
    cache: "no-store",
    headers: { authorization: `users API-Key ${key}` },
  });
  if (!res.ok) return null;
  return toWPPost((await res.json()) as PPost);
}

export async function findPostBySlug(slug: string): Promise<CMSPost | null> {
  const res = await cms<FindResult<PPost>>(
    "/posts",
    {
      where: { slug: { equals: safeDecode(slug) } },
      limit: 1,
      depth: 1,
      select: { ...LIST_SELECT, contentHtml: true, meta: true },
      populate: POPULATE,
    },
    [ALL_POSTS_TAG]
  );
  const doc = res?.docs[0];
  return doc && isDue(doc) ? toWPPost(doc) : null;
}

/**
 * Published-story count. No time filter, so the URL (and its hour-long cache)
 * stays stable; counts only sort and hide empty categories.
 */
export async function countPosts(where: Where = {}) {
  // Daily, not on every story save: it only orders the category menu (on every page).
  const res = await cms<{ totalDocs: number }>("/posts/count", { where: { and: [{ _status: { equals: "published" } }, where] } }, [COUNT_TAG]);
  return res?.totalDocs ?? 0;
}

// ---------- taxonomies ----------

export type CMSAuthor = { id: number; name: string; slug: string; description: string; avatar: WPMedia | null };

/** Author archive (/author/{slug}): any staff account; null for unknown slugs. */
export async function findAuthorBySlug(slug: string): Promise<CMSAuthor | null> {
  const res = await cms<FindResult<PUser>>(
    "/users",
    {
      where: { slug: { equals: safeDecode(slug) } },
      limit: 1,
      depth: 1,
      select: { name: true, slug: true, bio: true, avatar: true },
      populate: { media: POPULATE.media },
    },
    ["users"]
  );
  const u = res?.docs[0];
  if (!u) return null;
  const avatar = obj(u.avatar);
  return { id: u.id, name: u.name, slug: u.slug, description: u.bio ?? "", avatar: avatar ? toMedia(avatar) : null };
}

export async function findCategories(opts: { exclude?: number[] } = {}): Promise<WPCategory[]> {
  const res = await cms<FindResult<PTerm>>(
    "/categories",
    { pagination: false, depth: 0, sort: "order", where: opts.exclude?.length ? { id: { not_in: opts.exclude } } : {} },
    ["categories"]
  );
  const docs = res?.docs ?? [];
  const counts = await Promise.all(docs.map((c) => countPosts({ categories: { in: [c.id] } })));
  return docs
    .map((c, i) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description ?? "",
      count: counts[i],
      parent: idOf(c.parent as PTerm | number | null),
    }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);
}

export async function findCategoryBySlug(slug: string): Promise<WPCategory | null> {
  const res = await cms<FindResult<PTerm>>(
    "/categories",
    { where: { slug: { equals: safeDecode(slug) } }, limit: 1, depth: 0 },
    ["categories"]
  );
  const c = res?.docs[0];
  if (!c) return null;
  return { id: c.id, name: c.name, slug: c.slug, description: c.description ?? "", count: await countPosts({ categories: { in: [c.id] } }), parent: idOf(c.parent as PTerm | number | null) };
}

const toTag = (t: PTerm): WPTag => ({ id: t.id, name: t.name, slug: t.slug, description: t.description ?? "", count: t.postCount ?? 0 });

/** Tags with fewer stories are thin pages: noindex, and left out of the sitemap. */
export const MIN_INDEXED_TAG_POSTS = 3;

export async function findTags(q: { minCount?: number; perPage?: number; page?: number; offset?: number; search?: string; orderby?: "count" | "name"; order?: "asc" | "desc" }) {
  const perPage = q.perPage ?? 100;
  const and: Where[] = [{ postCount: { greater_than_equal: q.minCount ?? 1 } }];
  if (q.search) and.push({ name: { like: q.search } });
  const field = q.orderby === "name" ? "name" : "postCount";
  const dir = q.order ?? (field === "name" ? "asc" : "desc");
  const page = q.offset ? Math.floor(q.offset / perPage) + 1 : (q.page ?? 1);
  const res = await cms<FindResult<PTerm>>(
    "/tags",
    // pagination:false skips the COUNT of all ~44k used tags on every call;
    // no caller reads the total (the tag sitemap counts once via countTags).
    { where: { and }, limit: perPage, page, pagination: false, depth: 0, sort: `${dir === "desc" ? "-" : ""}${field}`, select: { name: true, slug: true, description: true, postCount: true } },
    [TAG_LISTS_TAG]
  );
  const data = (res?.docs ?? []).map(toTag);
  return { data, total: data.length, totalPages: data.length ? 1 : 0 };
}

export async function findTagBySlug(slug: string): Promise<WPTag | null> {
  const s = safeDecode(slug);
  const res = await cms<FindResult<PTerm>>("/tags", { where: { slug: { equals: s } }, limit: 1, depth: 0 }, [`tag-${s}`]);
  return res?.docs[0] ? toTag(res.docs[0]) : null;
}

export async function findTagByName(name: string): Promise<WPTag | null> {
  const res = await cms<FindResult<PTerm>>("/tags", { where: { name: { equals: name } }, limit: 1, depth: 0 }, ["tags"]);
  return res?.docs[0] ? toTag(res.docs[0]) : null;
}

/** Number of tags in the sitemap. */
export async function countTags() {
  const res = await cms<{ totalDocs: number }>("/tags/count", { where: { postCount: { greater_than_equal: MIN_INDEXED_TAG_POSTS } } }, [TAG_LISTS_TAG]);
  return res?.totalDocs ?? 0;
}

// ---------- pages ----------

export async function findPageBySlug(slug: string): Promise<WPPage | null> {
  const res = await cms<FindResult<PPage>>(
    "/pages",
    { where: { slug: { equals: slug } }, limit: 1, depth: 0, select: { slug: true, title: true, contentHtml: true, updatedAt: true } },
    ["pages", `page-${slug}`]
  );
  const p = res?.docs[0];
  if (!p) return null;
  return { id: p.id, slug: p.slug, modified: bangkok(p.updatedAt), title: { rendered: esc(p.title) }, content: { rendered: p.contentHtml ?? "" } };
}

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
