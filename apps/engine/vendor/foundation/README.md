# The design foundation: material a project may use

Owner and Alvien, 30 December 2026 (PRD section 19.2, `docs/aidlc/rancangan-agent-produk.md`). What the UI/UX Designer and the Software Engineer take real
type, icons and working parts from, without the internet. `src/foundation.ts` hands it out; `test/foundation.test.ts` holds the checksums.
Each file may go into a customer's project; its license goes with it.

| Folder | From | Version | License |
| --- | --- | --- | --- |
| `fonts/plus-jakarta-sans` | https://github.com/tokotype/PlusJakartaSans, by npm `@fontsource-variable/plus-jakarta-sans` | 6.0.1 | OFL-1.1 (`plus-jakarta-sans-OFL.txt`) |
| `fonts/manrope` | https://github.com/googlefonts/manrope, by npm `@fontsource-variable/manrope` | 6.0.0 | OFL-1.1 (`manrope-OFL.txt`) |
| `fonts/bricolage-grotesque` | https://github.com/ateliertriay/bricolage, by npm `@fontsource-variable/bricolage-grotesque` | 6.0.2 | OFL-1.1 (`bricolage-grotesque-OFL.txt`) |
| `fonts/instrument-sans` | https://github.com/Instrument/instrument-sans, by npm `@fontsource-variable/instrument-sans` | 6.0.0 | OFL-1.1 (`instrument-sans-OFL.txt`) |
| `fonts/figtree` | https://github.com/erikdkennedy/figtree, by npm `@fontsource-variable/figtree` | 6.0.0 | OFL-1.1 (`figtree-OFL.txt`) |
| `fonts/sora` | https://github.com/sora-xor/sora-font, by npm `@fontsource-variable/sora` | 6.0.1 | OFL-1.1 (`sora-OFL.txt`) |
| `fonts/newsreader` | http://github.com/productiontype/Newsreader, by npm `@fontsource-variable/newsreader` | 6.0.2 | OFL-1.1 (`newsreader-OFL.txt`) |
| `fonts/jetbrains-mono` | https://github.com/JetBrains/JetBrainsMono, by npm `@fontsource-variable/jetbrains-mono` | 6.0.1 | OFL-1.1 (`jetbrains-mono-OFL.txt`) |
| `icons/icons.txt` | https://lucide.dev, by npm `lucide-static`: 243 of its icons, one a line, drawings unchanged | 1.96.0 | ISC, part of it MIT (`icons/LICENSE`) |
| `components` | written here | | this repository's own |

Fonts: each is the family's `latin-wght-normal` file (upright, all weights in one, Latin letters: English and Indonesian), renamed, not changed. The packages
were checked against npm's sha512 before anything was taken from them.

No photos: a person's own always come first, and no stock photo is given out until one with a recorded license lies here. A screen is designed to be good without.
