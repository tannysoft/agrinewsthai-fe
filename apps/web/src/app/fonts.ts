import localFont from "next/font/local";
import { Google_Sans, Noto_Sans_Thai } from "next/font/google";

// Trimmed copies come first (see fonts/README.md). The font loader only takes
// literals, so the ranges are repeated. No Arial fallback on these: it has
// Thai letters and would win over the Thai file that follows.

const googleSansLatin = localFont({
  src: "./fonts/google-sans-latin.woff2",
  variable: "--font-google-sans-latin",
  weight: "400 700",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+20-7E, U+A0, U+A9, U+AE, U+B0, U+B1, U+B7, U+BD, U+D7, U+2013, U+2014, U+2018, U+2019, U+201C, U+201D, U+2022, U+2026",
    },
  ],
});

const googleSansThai = localFont({
  src: "./fonts/google-sans-thai.woff2",
  variable: "--font-google-sans-thai",
  weight: "400 700",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+2D7, U+303, U+331, U+E01-E5B, U+200C-200D, U+25CC" }],
});

// Headings and the navigation menu.
const notoLatin = localFont({
  src: "./fonts/noto-sans-thai-latin.woff2",
  variable: "--font-noto-latin",
  weight: "500 700",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+20-7E, U+A0, U+A9, U+AE, U+B0, U+B1, U+B7, U+BD, U+D7, U+2013, U+2014, U+2018, U+2019, U+201C, U+201D, U+2022, U+2026",
    },
  ],
});

const notoThai = localFont({
  src: "./fonts/noto-sans-thai-thai.woff2",
  variable: "--font-noto-thai",
  weight: "500 700",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+2D7, U+303, U+331, U+E01-E5B, U+200C-200D, U+25CC" }],
});

// The full fonts, downloaded only for characters the copies don't have (é, ₂…).
const googleSans = Google_Sans({
  variable: "--font-google-sans",
  subsets: ["latin", "thai"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  preload: false,
});

const notoSansThai = Noto_Sans_Thai({
  variable: "--font-noto-sans-thai",
  subsets: ["latin", "thai"],
  weight: ["500", "600", "700"],
  display: "swap",
  preload: false,
});

export const fontVariables = [googleSansLatin, googleSansThai, notoLatin, notoThai, googleSans, notoSansThai]
  .map((f) => f.variable)
  .join(" ");
