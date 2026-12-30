import { LateScript } from "./LateScript";

/** GA4. The inline part queues the page view at once; gtag.js sends it when loaded. */
export function Analytics({ gaId }: { gaId: string }) {
  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`,
        }}
      />
      <LateScript id="ga4" src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} />
    </>
  );
}
