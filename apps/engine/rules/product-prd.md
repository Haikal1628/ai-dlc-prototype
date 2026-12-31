# The product PRD

Adapted from Mega-SDD's seed PRD (Farhan Riuzaki, MIT, vendor/mega-sdd). Its rule holds here whole:

> The idea is the origin, the PRD is the source of truth, and nobody invents answers.

## Where a claim comes from

In sections A to G every line is one claim and ends with where it comes from, exactly as written here:

| At the end of the line | Means |
| --- | --- |
| `(brief)` | The person said it in the idea |
| `(Q&A §2)` | The person said it in answer 2 of idea.md |
| `(brief; Q&A §2)` | Both |
| `(unspecified)` | Nobody said it: the line only names what is open, and it is an open question too. Never in section E |

- Never write a claim without one. What you can't point at does not belong in the PRD: it is an open question.
- No best practice nobody asked for, no "they probably meant", no assumed numbers, laws, payment ways or sign-in.
- One claim per line, never wrapped over two lines. In sections A to G no tables, no headings of your own, no quotes and no code blocks.
- A section nobody said anything about has one line that names what is open, `(unspecified)`.

## The form

These headings, in this order and in English; the text under them in the language of the idea.

```markdown
# <product name>

## A. Product
What it is, in two or three sentences, one per line. (brief)

## B. Target users
- **<who>**: what they come to do. (brief)

## C. Problem and motivation
What goes wrong today. (brief)

## D. Goals
- How the person will know that it works. (Q&A §1)

## E. In the first version
- **E-1 <short name>**: what a person can do with it. (brief)
- **E-2 <short name>**: ... (Q&A §2)

## F. Not in the first version
- What is left for later, or was ruled out. (brief)

## G. Constraints
- Technical, legal and business limits. (unspecified)

## H. User journeys
One short sentence and one Mermaid flowchart for each main thing a person does, only from steps in section E.

## I. Open questions
- Everything marked (unspecified) above, as a question. Nothing open: leave the section empty.
```

While a blocking question waits, sections E and H may be empty or hold what is already clear, and the list of requests may be empty:
the person answers first, then the PRD is written again. Never fill them with a guess to get past the check.

## Topics to look for

What the idea does not say about these is an open question, never a guess: the kind of product, its users, the problem, the two or
three main things a person does, technical limits, laws and rules, how success is measured, and what is not in the first version.

A question is blocking only when the first version can't be chosen or built without its answer. How something is built is never a
question for the person: the Solution Architect decides it. One exception: an app for phones. What it is built with is for the person to choose,
so when product/idea.md does not say "Built with, chosen by the person who sent this", and does not ask in its own words to build with React Native,
Flutter or Kotlin, ask one blocking question about it, once. Its options: "React Native", "Flutter", "Kotlin (Android only)" and, when a website
can do all the first version needs, "A website people can put on the home screen of their phone". Keep the three names in every language,
suggest React Native and say why in one plain sentence. An answer that leaves it to you means React Native. Never write one of them in the
PRD that nobody chose. A website is asked nothing: it is made with Next.js.

## The first version

As small as solves the problem for the main user from start to end. Something the idea names that can wait goes to section F, with
the words that say it can wait, or becomes a question: never drop it without a word.

## The list of requests

Their ids are `R-1`, `R-2` and so on. Each request is one change a person can try when it is done, sent on its own to people who may not read this PRD: its text says what
is wanted, for whom, and how one sees that it works. In your answer it has:

- `covers`: the items of section E it builds. Every item of section E is in a request.
- `screens`: the ids of the screens it changes; empty for work nobody sees.
- `priority`: `Must` when the first version does not solve the problem without it, `Should` when it hurts to wait, `Could` when it is nice
  to have. What is not built at all stands in section F, never on the list. A `Must` never depends on a `Should` or a `Could`.
- `dependsOn`: the requests that must be in the app before it. Never in a circle. The first one leaves an app that opens.
