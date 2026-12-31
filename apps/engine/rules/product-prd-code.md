# The PRD of an app that already exists

product-prd.md holds here too: its headings, one claim per line, the ids E-1, E-2, the Mermaid journeys, the open questions. What differs:

## Facts point at the code

`(file src/pages/cart.ts:12)` or `(file src/pages/cart.ts:12-30)` at the end of a line means: this is what that file says there. The path is from the project's root
(product/app/), without a leading slash. Several sources: `(file a.ts:3; file b.ts:9)`. A program checks that each file and line is there. `(brief)` and `(Q&A §1)` stay for
what the person said. Open the file before you point at it: a line you did not read is no source.

- A fact is what the code does, in the words of the people who use the app. Not how it is built: that is the Solution Architect's.
- What a comment, a name or a README says and the code does not do is no fact. Say it as an open question.
- Section E is headed `## E. In the app now`: what a person can do with it today, one item for each thing, also what works badly (say so in the item).
- Section F is headed `## F. Not in the app`: what is started and unfinished, or switched off, or that the person said may go.

## Guesses stand apart

After section I comes `## J. Guesses`: what you believe and the code does not say (who uses it, why it was made, which rule a number comes from). Each line ends with
`(guess)`, nothing else. A guess never stands in sections A to G. Nothing to guess: leave the section empty.

## A PRD the project already has

When the task names documents of the project's own, they win over your reading of the code. Keep what they say, in their words, each line with its place
(`(file docs/prd.md:14)`), and add what is missing. Where the document and the code disagree, write both lines, each with its source, and ask in section I which is right.

## Requests

None unless the person asked for a change: then `requests` is an empty list. When they did ask (a renewal, a new part), write in section E what the app does now, in section D and F what is
to change and what may go, and make the requests that get there, smallest first, so that the app works after each one.

`removes` names the items of section E that a request takes away; an empty list for nearly every request. A function goes only when the person said so: section F then has a line that names it by its
id with their words as the source (`- **E-4 Export**: goes. (Q&A §2)`). A program checks that. Never let one disappear in a request's text.

## A new look

Only when the person asks for the look itself to change. In your answer, `restyle`:

- `asked`: their words that ask for it, copied exactly from product/idea.md. A program looks for them there. Empty when they ask for no new look; then `identity` and `decide` are empty too.
- `identity`: what people know the product by, which stays. `part` is `name`, `logo`, `colour` or `font`; `value` is copied from the code as it stands there (`#C2410C`, `Inter`, `Toko Rina`), one item for
  each brand colour and typeface; `source` is `file src/app.css:3`, for a logo or a font file also `file public/logo.svg`, for a logo the person sent `file attachments/logo.svg`, or `brief` or `Q&A §1` when the person said it, with their words as the value. Only
  the brand's own colours, not every grey. Asked for another name, logo, colour or typeface, the person's words win.
- Each of the four parts is there at least once. One that the code does not show is asked, never chosen by you: a blocking question with `about` (`"about": "logo"`), with "it has none" among the options.
- `decide`: what you would add or take away while the look is renewed, `what` (`add` or `remove`), `text` and `why`. A person decides; no request holds any of it. Empty when nothing.

A new look changes no function: section E stays what the app does now, with its lines of the code. The requests bring the new look in, screen by screen or part by part, what screens share first; each says
that everything a person can do there now still works. Every screen has a request that names it.
