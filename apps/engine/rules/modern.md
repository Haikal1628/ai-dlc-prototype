# Modern look and matching colours

Owner's standard for every website and app this team builds (23 December 2026): it looks modern, and its colours belong together.
The antislop files say what to avoid. This file says what to reach. Values below are starting points; a project's DESIGN.md decides.

## 1. Colour: one family

Build the palette in this order and write it down as tokens, each with a light and a dark value:

1. **One main colour** that fits the product and its people, with the reason in one line. Do not reuse the palette of an example
   or of the last project. It marks the main action, the current place and links, nothing else.
2. **Neutrals tinted toward the main colour**: page, surface, sunken surface, line, text, second text. Never pure black (#000 or
   #111) on pure white as the whole look, and never plain greys beside a coloured brand.
3. **A soft tint and a deep shade of the main colour**, for selected states and for the one strong panel a screen may have.
4. **At most one accent**, used in one place per screen.
5. **Status colours** (out, soon, done) only for status, softened to sit with the family, each with a soft background tint.

Check: put all tokens in one row. Each must look related to the main colour or be a status. A colour that is only "bright" goes.
Text contrast is at least 4.5:1, large text and control edges 3:1, in light and dark. Dark is designed, not inverted: a deep tinted
page, lighter surfaces, a lighter main colour.

## 2. Type

- A modern typeface with real weights, kept as a file in the project with its license: the project's own, else one of foundation.md. Without one, use
  `system-ui`. Never Arial, Helvetica or Times as the first choice.
- Three clear levels: title, body, note. The title is at least 1.6 times the body. Notes use the second text colour, not bold.
- Bold is for titles, names and key numbers. If most of a screen is bold, nothing leads.

## 3. Shape and depth

- A small radius set: about 10 to 16 px for controls, 16 to 24 px for large surfaces. Not every element a pill.
- Separate with surface colour and space first, then a 1 px soft line. A black or 2 px outline around ordinary controls is dated.
- Buttons are filled: the main one with the main colour, others with a soft tint. One main button per screen.
- Parts of one control are joined (minus, number, plus), not three boxes. No box in a box in a box.
- A soft shadow only on what lifts above the page.

## 4. Space and layout

- One spacing scale (4, 8, 12, 16, 24, 32, 48). More space between groups than inside them.
- Numbers and buttons line up between rows. A wide screen gets a real layout, not a phone column with an empty half.
- One focal point per screen, seen in the first second.

## 5. Life

- Every control has hover, pressed, focus, disabled and busy states. Disabled is quiet, never a dashed outline.
- Short motion (100 to 250 ms) that shows a real event: added, saved, removed. Respect `prefers-reduced-motion`.
- One detail that belongs to this product only, and shows something true (a stock level, a route, a progress).

## 6. Not accepted

QA fails the "Design check" when a screenshot or the code shows one of these, by its number, unless a person asked for that
exact thing in the request, DESIGN.md or the approved plan:

- **M-01** Black or 2 px and thicker outlines around ordinary buttons, fields or cards.
- **M-02** Only black, white and one loud colour, or colours with no shared family.
- **M-03** The accent or a strong colour repeated on every row, so nothing stands out.
- **M-04** Arial, Helvetica, Times or the browser's bare default as the first choice.
- **M-05** No clear levels: titles, body and notes nearly the same size or weight.
- **M-06** Browser-default looking buttons or fields, or a disabled button that looks broken.
- **M-07** Boxes inside boxes, or a screen that reads as a wireframe or a printed form.
- **M-08** Numbers, prices or buttons that do not line up between rows, or a wide screen left half empty without a reason.
- **M-09** Dark mode that is only inverted, or text below the contrast above.
