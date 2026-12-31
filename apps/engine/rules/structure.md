# New Order's standard for how code is laid out

One layout for each kind of project, so that two projects look alike to whoever opens them. A new project gets the part of its kind, word
for word, as `docs/structure.md`; from then on that file holds. The first column of each table is also read by a machine: a new code file
that lies in none of those folders sends the plan or the change back.

## Kind: web

A web app with Next.js (App Router), TypeScript and Tailwind CSS, run and installed with Bun. Settings of the tools lie at the root.

| Where | What belongs there |
| --- | --- |
| `src/app/` | Addresses only: `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `route.ts`. A page reads its data, checks who may see it and shows a part of a feature; it holds no rule of the business |
| `src/proxy.ts`, `src/instrumentation.ts`, `src/instrumentation-client.ts`, `src/mdx-components.tsx` | The files Next.js itself reads, and only here: what runs before a page (a redirect, the check of a sign-in), what runs when the server starts. Beside `src/`, at the root, Next.js would never read them. Only those the app needs |
| `src/features/<name>/` | One thing people do or manage, such as `job-listings`: `components/`, `actions.ts` (takes in what a form sends and stays thin), `queries.ts` (all that is read from and saved to the database; each checks who may, and gives back only what is needed), `rules.ts` (decisions, without a screen or a database), `schema.ts` (checks what comes in), `types.ts`. Only the files it needs |
| `src/components/ui/` | Small parts with no knowledge of the business: a button, a field, a dialog |
| `src/components/layout/` | The frame around the pages: header, navigation, footer |
| `src/lib/` | Helpers two or more features use: dates, money, sign-in. Never a rule of one feature |
| `src/db/` | The connection, the tables and the example data |
| `src/styles/` | `tokens.css`: the one place for colours, type and spacing, light and dark. `globals.css` loads Tailwind, then the tokens. `fonts/` holds the font files |
| `src/types/` | Types of packages that bring none |
| `test/unit/` | Tests, in the same folders as what they test below `src/` |
| `test/e2e/` | Tests that use the app in a browser |
| `scripts/` | Programs a person or CI starts by hand |
| `public/` | Pictures and icons, as they are served |
| `docs/` | `structure.md`, `product/` when the project has a product plan, and `decisions/`: a short file for a technical choice that is hard to undo, with what was chosen and why. Only when there is one |

- Who may use whom goes one way: `src/app/` uses features, features use `src/components/`, `src/lib/` and `src/db/`, never the other way round.
  - A feature never reaches into another feature's files, but for its `types.ts`. What both need moves to `src/lib/` or `src/components/ui/`.
  - Of a feature only `queries.ts` uses `src/db/`. A page reads through it and hands the data to a component; a component never reads by itself.
  - `rules.ts`, `schema.ts` and `types.ts` know no screen, no database, no React and no Next.js, so a test needs nothing but the values.
  - An action checks what came in (`schema.ts`), asks `rules.ts`, saves through `queries.ts`, and does no more.
- Styles are Tailwind classes in the component itself. `postcss.config.mjs` names the plugin `@tailwindcss/postcss`; there is no `tailwind.config`.
  `globals.css` begins with `@import "tailwindcss";` and `@import "./tokens.css";`. `tokens.css` holds the values as variables, with those of dark
  beside them, and gives them to Tailwind in `@theme inline`. That block starts with `--color-*: initial;`: Tailwind's own colours are off, so a
  class such as `bg-blue-500` does nothing and only the colours of this project's design make a class (`bg-brand`, `text-ink`).
- A class never carries a value of its own (`bg-[#0f6b57]`, `p-[13px]`): what is missing becomes a token first. Classes that come back together
  become a component in `src/components/ui/`. A `.module.css` beside its component is only for what no class can say.
- `package.json` has the scripts `dev`, `build`, `start`, `lint` (`eslint .`) and `format` (`prettier --write .`). `tsconfig.json` maps `@/*`
  to `src/*` and has `"types": ["bun"]`, or the build stops at the unit tests. `eslint.config.mjs` is this file,
  word for word, so that lint refuses what goes the wrong way; a project may add to it, never take out:

```js
import { existsSync, readdirSync } from "node:fs";
import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

// Which part of the code may use which: docs/structure.md, "Who may use whom".
const at = "./src/features";
const names = existsSync(at) ? readdirSync(at, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name) : [];
const zones = [
  { target: at, from: "./src/app", message: "A feature never uses a page." },
  { target: ["./src/components", "./src/lib", "./src/db"], from: [at, "./src/app"], message: "Shared code knows no feature and no page." },
  { target: ["./src/app", "./src/components"], from: "./src/db", message: "Only queries.ts of a feature uses the database." },
  ...names.flatMap((name) => {
    const own = `${at}/${name}`;
    return [
      { target: own, from: at, except: [`./${name}`, ...names.map((other) => `./${other}/types.ts`)], message: "Of another feature only types.ts may be used." },
      { target: readdirSync(own).filter((f) => f !== "queries.ts").map((f) => `${own}/${f}`), from: "./src/db", message: "Only queries.ts of a feature uses the database." },
      { target: `${own}/components`, from: `${own}/queries.ts`, message: "The page reads the data and hands it to the component." },
      { target: ["rules.ts", "schema.ts", "types.ts"].map((f) => `${own}/${f}`), from: [`${own}/queries.ts`, `${own}/actions.ts`, `${own}/components`, "./src/components"], message: "Decisions know no screen and no database." },
    ];
  }),
];

const config = [
  ...next,
  ...typescript,
  { rules: { "import/no-restricted-paths": ["error", { zones }] } },
  { files: ["src/features/*/{rules,schema,types}.ts"], rules: { "no-restricted-imports": ["error", { patterns: ["react", "react-dom", "next", "next/*"] }] } },
];
export default config;
```

- These versions are known to work together: next 16.4.5, react and react-dom 19.3.0; for development tailwindcss and @tailwindcss/postcss 4.3.3,
  typescript 6.0.3, @types/bun 1.4.3, @types/react and @types/react-dom 19.2.0, eslint 9.39.5, eslint-config-next 16.4.5, prettier 3.10.3.

## Kind: page

Plain pages with HTML, CSS and JavaScript: no package to install and nothing to build. Only for a request that asks for it, or that truly
needs no more than a page or two without stored data.

| Where | What belongs there |
| --- | --- |
| `src/<name>.html` | One file for each page; the first one is `src/index.html` |
| `src/features/<name>/` | The script and the styles of one thing people do on a page |
| `src/components/` | Parts more than one page uses |
| `src/lib/` | Helpers with no knowledge of a page |
| `src/styles/` | `tokens.css` and `globals.css`: the one place for colours, type and spacing |
| `src/assets/` | Pictures, fonts and icons |
| `test/unit/` | Tests, in the same folders as what they test below `src/` |

- A page loads its scripts as modules. No script or style stands inside the HTML but what has to run before the page shows.

## Kind: service

A server without pages, with Bun and TypeScript.

| Where | What belongs there |
| --- | --- |
| `src/server.ts` | Starts the server and nothing else |
| `src/features/<name>/` | One thing the service does: `routes.ts` (addresses, checks of what comes in), `service.ts` (the work), `queries.ts` (stored data), `rules.ts` (decisions), `types.ts`. Only the files it needs |
| `src/lib/` | Helpers two or more features use: settings, errors, log |
| `src/db/` | The connection, the tables and the example data |
| `test/unit/` | Tests, in the same folders as what they test below `src/` |
| `test/api/` | Tests that call the running service |
| `scripts/` | Programs a person or CI starts by hand |

- A feature never reaches into another feature's files, but for its `types.ts`. What both need moves to `src/lib/`.
- `package.json` has the scripts `start`, `typecheck` (`tsc --noEmit`) and `format` (`prettier --write .`). For development: typescript 6.0.3,
  @types/bun 1.4.3 (with `"types": ["bun"]` in `tsconfig.json`), prettier 3.10.3.

## Kind: mobile

An app for phones with Expo (React Native, Expo Router) and TypeScript, run and installed with Bun. Settings of the tools lie at the root.

| Where | What belongs there |
| --- | --- |
| `src/app/` | Addresses only: `_layout.tsx`, `index.tsx`, `jobs/[id].tsx`. A screen here shows a part of a feature; it holds no rule of the business |
| `src/features/<name>/` | One thing people do or manage, such as `job-listings`: `components/`, `queries.ts` (what is read and saved), `rules.ts` (decisions, without a screen), `types.ts`. Only the files it needs |
| `src/components/ui/` | Small parts with no knowledge of the business: a button, a field, a dialog |
| `src/components/layout/` | The frame around the screens: header, tabs, safe area |
| `src/lib/` | Helpers two or more features use: dates, money, sign-in, storage. Never a rule of one feature |
| `src/styles/` | `tokens.ts`: the one place for colours, type and spacing, light and dark |
| `src/types/` | Types of packages that bring none |
| `test/unit/` | Tests, in the same folders as what they test below `src/` |
| `scripts/` | Programs a person or CI starts by hand, `preview.ts` among them |
| `assets/` | Pictures, fonts and icons |

- A feature never reaches into another feature's files, but for its `types.ts`. What both need moves to `src/lib/` or `src/components/ui/`.
- `deploy.preview` in `.aidlc/project.json` starts `scripts/preview.ts`, the web version of the app. That is how people and the checks open it, so it comes with the first screen.
- `package.json` has `"main": "expo-router/entry"` and the scripts `start` (`expo start`), `build` (`tsc --noEmit && expo export --platform web`),
  `preview` (`bun scripts/preview.ts`), `lint` (`eslint .`) and `format` (`prettier --write .`). `.gitignore` names `node_modules/`, `dist/`,
  `.expo/` and `expo-env.d.ts`.
- `app.json` has the app's name, a `scheme`, `"userInterfaceStyle": "automatic"`, `"plugins": ["expo-router"]`, `android.package`, and
  `"web": { "bundler": "metro", "output": "single" }`. `tsconfig.json` extends `expo/tsconfig.base` and has `"strict": true`,
  `"types": ["bun"]` and the path `@/*` for `./src/*`. `eslint.config.mjs` spreads the list `eslint-config-expo/flat.js`
  and leaves out `dist/**` and `.expo/**`.
- The app is checked in a browser: a part that only a phone has, such as the camera, gets a plain answer there instead of an error.
- `bun test` cannot load React Native. A decision lies in `rules.ts` and is tested there; what a screen shows is proven by the states of screens.json.
- These versions are known to work together: expo 58.1.5, expo-router 58.1.2, expo-constants 58.0.16, expo-linking 58.0.18, expo-status-bar 58.0.6,
  @expo/metro-runtime 58.0.19, react and react-dom 19.3.0, react-native 0.88.2, react-native-web 0.21.4, react-native-safe-area-context 5.11.1,
  react-native-screens 4.31.0; for development typescript 6.0.3, @types/bun 1.4.3, @types/react 19.2.0, eslint 9.39.5, eslint-config-expo 58.0.4,
  prettier 3.10.3. Another Expo package has to be the version made for Expo 58.

## Names

- File and folder names: `kebab-case`
- Names of files, folders and code are English, and short: `job-seekers`, not a piece of a sentence. What people read on a screen is in the
  project's language.
- A name says what is inside: `format-money.ts`, not `utils.ts`, `helpers2.ts` or `new-page.ts`.
- A component is written `JobCard` in `job-card.tsx`; a function starts with a verb.

## When a file is split

- Longest file: `400` lines
- One file has one concern. Split it when it holds two that change for different reasons, when a part of it is needed elsewhere, or when it
  nears the longest length. A file that is only long because it holds a list may stay whole below that length.
- Do not split ahead of need: no folder with a single re-export, no layer that only passes a call on.

## One place for colours and styles

- Every colour, type size, radius and shadow is a token in the tokens file of `src/styles/`. A component uses tokens, never a value of its own.
- The styles of a part lie beside that part, not in one sheet for the whole app.

## Before you add something

- Look for what is there first: a component, a helper, a token, a query. Use it, or widen it where both uses stay simple.
- The same rule is written once. Two places that must agree call the same function.
