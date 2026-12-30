Trimmed copies of the two site fonts (both SIL OFL), 64 KB instead of 110 KB.
Same shapes; only what the site never uses is gone.

- `*-latin`: ASCII plus the symbols in the unicode ranges in `../fonts.ts`
- `*-thai`: all Thai characters
- Noto Sans Thai keeps weights 500–700 (headings and menu), Google Sans 400–700

Any other character falls back to the full Google font, which `../fonts.ts`
loads only when a page needs it.

Rebuilt with fonttools from the files `next/font/google` downloads:

    fonttools varLib.instancer noto.woff2 wght=500:700 -o noto.ttf
    pyftsubset noto.ttf --flavor=woff2 --unicodes=<that range, or '*'> \
      --layout-features=ccmp,locl,rlig,liga,calt,clig,kern,dist,mark,mkmk,tnum
