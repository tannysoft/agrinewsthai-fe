/**
 * Schema.org JSON-LD builders.
 *
 * All helpers produce plain objects — render via `<script type="application/ld+json">`
 * using the <JsonLd> component.
 */

import {
  WPPost,
  WPCategory,
  WPTag,
  getBylineName,
  getExcerpt,
  getFeaturedImage,
  getPrimaryCategory,
  getPostHref,
  stripHtml,
} from "./wp";
import type { RankMathHead } from "./rankmath";

export const SITE_URL = "https://www.agrinewsthai.com";
/** Share image (PNG: Facebook ignores SVG) for pages without a photo; a page's own openGraph replaces the layout's. */
export const DEFAULT_OG_IMAGES = [{ url: "/og-default.png", width: 1200, height: 630, alt: "เรื่องเล่าข่าวเกษตร" }];
export const SITE_NAME = "เรื่องเล่าข่าวเกษตร";
export const SITE_LOGO = `${SITE_URL}/logo.svg`;
/** Google requires a raster publisher logo for news results; app/icon.png is 512×512. */
export const SITE_LOGO_RASTER = `${SITE_URL}/icon.png`;

export type JsonLd = Record<string, unknown>;

/** Organization schema — publisher identity. */
export function organizationSchema(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    alternateName: "AgriNewsThai",
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      "@id": `${SITE_URL}/#logo`,
      url: SITE_LOGO_RASTER,
      contentUrl: SITE_LOGO_RASTER,
      width: 512,
      height: 512,
      caption: SITE_NAME,
    },
    image: { "@id": `${SITE_URL}/#logo` },
    sameAs: [
      "https://www.facebook.com/agrinewsthai",
      "https://www.youtube.com/@agrinewsthai",
    ],
  };
}

/** WebSite schema with SearchAction (powers Google sitelinks search box). */
export function websiteSchema(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: SITE_URL,
    name: SITE_NAME,
    description:
      "ข่าวสาร ความรู้ และภูมิปัญญาการเกษตรไทย — ทันสมัย อ่านง่าย ใช้ได้จริง",
    publisher: { "@id": `${SITE_URL}/#organization` },
    inLanguage: "th-TH",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

/**
 * NewsArticle schema for a single post.
 * Prefers Rank Math metadata when available, falls back to WP fields.
 */
export function newsArticleSchema(
  post: WPPost,
  rankMath?: RankMathHead | null
): JsonLd {
  const href = getPostHref(post);
  const url = `${SITE_URL}${href}`;
  const stripSuffix = (s?: string) =>
    s?.replace(/\s+[»&].*$/, "").trim() ?? undefined;
  const title =
    stripSuffix(rankMath?.ogTitle) ||
    stripSuffix(rankMath?.title) ||
    stripHtml(post.title.rendered);
  const description =
    (rankMath?.ogDescription || rankMath?.description || getExcerpt(post, 250))
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  // Same image and size as the page's og:image (see generateMetadata in the article page).
  const featured = getFeaturedImage(post, "large");
  const img = rankMath?.ogImage || featured?.src || SITE_LOGO_RASTER;
  const imgW = rankMath?.ogImageWidth ?? featured?.width;
  const imgH = rankMath?.ogImageHeight ?? featured?.height;
  const byline = getBylineName(post);
  const isEditorial = byline === "กองบรรณาธิการ";
  const category = getPrimaryCategory(post);
  const tags = (post._embedded?.["wp:term"]?.flat() ?? [])
    .filter((t) => t.taxonomy === "post_tag")
    .map((t) => t.name);

  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "@id": `${url}#article`,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    url,
    headline: title.slice(0, 110),
    alternativeHeadline: title,
    description: description.slice(0, 250),
    // WordPress-shaped dates: `date`/`modified` are Bangkok wall time without a zone.
    datePublished: rankMath?.articlePublishedTime || `${post.date_gmt}Z`,
    dateModified: rankMath?.articleModifiedTime || (post.modified_gmt ? `${post.modified_gmt}Z` : `${post.date_gmt}Z`),
    inLanguage: "th-TH",
    articleSection: category?.name,
    keywords: tags.length ? tags.join(", ") : undefined,
    image: {
      "@type": "ImageObject",
      url: img,
      ...(imgW && imgH ? { width: imgW, height: imgH } : {}),
    },
    // Login names ("opabo") are not shown publicly; credit the newsroom instead.
    author: isEditorial
      ? { "@type": "Organization", name: `${byline} ${SITE_NAME}`, url: `${SITE_URL}/about` }
      : { "@type": "Person", name: byline },
    publisher: { "@id": `${SITE_URL}/#organization` },
    isPartOf: { "@id": `${SITE_URL}/#website` },
  };
}

/** BreadcrumbList — one item per segment, last item = current page. */
export function breadcrumbSchema(
  items: { name: string; url: string }[]
): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

/** CollectionPage for category/tag/archive pages. */
export function collectionSchema(params: {
  url: string;
  name: string;
  description?: string;
  itemCount?: number;
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${params.url}#collection`,
    url: params.url,
    name: params.name,
    description: params.description,
    inLanguage: "th-TH",
    isPartOf: { "@id": `${SITE_URL}/#website` },
    publisher: { "@id": `${SITE_URL}/#organization` },
    ...(params.itemCount != null && {
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: params.itemCount,
      },
    }),
  };
}

export function tagCategoryToCollection(
  t: WPCategory | WPTag,
  url: string
): JsonLd {
  return collectionSchema({
    url,
    name: t.name,
    description: stripHtml(t.description),
    itemCount: t.count,
  });
}
