import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { countHit, match, normalizePath, rules } from "@/lib/redirects";

/**
 * Redirects managed in the CMS (SEO → Redirects). Rules live in memory and
 * refresh about once a minute (src/lib/redirects.ts), so ordinary requests
 * pass straight through without touching the CMS.
 */
export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const background = (p: Promise<unknown>) => event.waitUntil(p);
  const { pathname, search } = request.nextUrl;
  const found = match(await rules(background), pathname, search);
  if (!found) return NextResponse.next();

  countHit(found.rule.id, background);
  if (found.rule.type === "410" || !found.destination) {
    return new NextResponse("410 Gone — เนื้อหานี้ถูกลบออกถาวรแล้ว", {
      status: 410,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" },
    });
  }

  const target = new URL(found.destination, request.url);
  // A rule pointing at its own URL would loop forever.
  if (target.origin === request.nextUrl.origin && normalizePath(target.pathname, target.search) === normalizePath(pathname, search)) {
    return NextResponse.next();
  }
  return NextResponse.redirect(target, Number(found.rule.type));
}

export const config = {
  // Every page and old WordPress URL; not Next.js internals or the site's own API.
  matcher: ["/((?!_next/|api/|favicon\\.ico$|icon\\.png$|apple-icon\\.png$).*)"],
};
