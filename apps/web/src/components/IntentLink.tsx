"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A <Link> that loads the next page when someone points at, touches or tabs to
 * it, not as soon as it is on screen. Listing pages show dozens of links, and
 * fetching them all competes with the photos (and costs a request each).
 */
export function IntentLink(props: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [intent, setIntent] = useState(false);
  const start = () => setIntent(true);
  return (
    <Link {...props} prefetch={intent ? null : false} onPointerEnter={start} onTouchStart={start} onFocus={start} />
  );
}
