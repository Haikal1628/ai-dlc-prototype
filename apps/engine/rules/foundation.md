# Foundation: real material you may use

Fonts, icons and parts that lie ready, with their licenses. Take them when the project has none of its own: a font, an icon set or a component the
project already uses comes first, always. A logo, a photo and a brand colour come from the person, never from here and never made up.

## Fonts

Variable fonts, upright, for English and Indonesian. Name the file in the code; the Orchestrator puts it there with its license. You cannot write it yourself.

| File | Weights | Character | For |
| --- | --- | --- | --- |
| plus-jakarta-sans.woff2 | 200 to 800 | round, friendly, clear | services for the public, shops, education |
| manrope.woff2 | 200 to 800 | even, technical, calm | dashboards, money, data |
| bricolage-grotesque.woff2 | 200 to 800 | uneven, lively, with an accent | headings of a place, a campaign, food, culture |
| instrument-sans.woff2 | 400 to 700 | narrow, precise, neutral | text in dense work screens |
| figtree.woff2 | 300 to 900 | simple, light, open | text on a phone, health, travel |
| sora.woff2 | 100 to 800 | wide, geometric, sure | headings of a technical or sports product |
| newsreader.woff2 | 200 to 800 | a serif for reading | news, stories, law; headings with weight |
| jetbrains-mono.woff2 | 100 to 800 | fixed width | codes, numbers of an order, a log; never for a look |

Pairs that work (heading, text): bricolage-grotesque with instrument-sans; newsreader with figtree; sora with manrope; plus-jakarta-sans alone;
manrope alone. At most two families. Choose by the product's character and write the reason in one sentence; the first row is not a default.

In CSS, from the folder of the CSS file: `@font-face { font-family: "Heading"; src: url("fonts/sora.woff2") format("woff2"); font-weight: 100 800; font-display: swap; }`
In Next.js: `localFont({ src: "../styles/fonts/sora.woff2", weight: "100 800", variable: "--font-sora" })` in `src/app/layout.tsx`; with Tailwind, `tokens.css` then says `--font-heading: var(--font-sora), system-ui, sans-serif;` and the class is `font-heading`. Keep the file name. Always give a fallback (`system-ui, sans-serif`).

## Icons

foundation-icons.txt has one icon a line: name | words | what goes inside the svg. Its first line is the svg element around it. Grep it by what the icon means
("truck", "money"); never read it whole. Copy only the icons you use, in one place of the code, with the comment `Icons: Lucide, ISC license, https://lucide.dev/license`.
One set for one product: when the project has icons, use those. No emoji in place of an icon. A button with only an icon has an `aria-label`.

## Parts

foundation-parts.html and foundation-parts.css hold buttons, fields, a list, a table, a dialog, navigation, and the empty, failed and waiting states, for desktop and
phone, light and dark, with focus, keyboard and contrast right. Take the structure, the states and the sizes. Never take the look as it is: colours, type, corners and spacing
are the product's own, from DESIGN.md, and a screen that shows these stand-in values is not designed yet. Change a pair of colours and you check its contrast again (4.5:1 for text,
3:1 for the edge of a field). Leave out every part you do not use. Where the project has components, its own win.

## Photos

A photo the person gave comes first, whole and unchanged. None lies here. Without a photo, design a screen that is good without one: type, space, colour, a real
drawing of data, icons. Never a grey box, never a photo from a site, never a person or a customer that does not exist.
