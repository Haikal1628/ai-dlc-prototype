# New Order's standard for how code is laid out

One layout for each kind of project, so that two projects look alike to whoever opens them. A new project gets the part of its kind, word
for word, as `docs/structure.md`; from then on that file holds. The first column of each table is also read by a machine: a new code file
that lies in none of those folders sends the plan or the change back. A part whose heading names a kind, such as "Names (flutter)", stands in
place of the one without it for that kind.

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

// Packages that reach a database: one the project adds joins this list.
const database = { regex: "^(bun|bun:sqlite|pg|postgres|mysql2|better-sqlite3|mongodb|mongoose|drizzle-orm|@prisma/client|@libsql/client|@neondatabase/serverless)(/|$)", message: "Only src/db/ and queries.ts of a feature use the database." };
const screen = { regex: "^(react|react-dom|next)(/|$)", message: "Decisions know no screen." };

const config = [
  ...next,
  ...typescript,
  { rules: { "import/no-restricted-paths": ["error", { zones }] } },
  { files: ["src/**"], ignores: ["src/db/**", "src/features/*/queries.ts"], rules: { "no-restricted-imports": ["error", { patterns: [database] }] } },
  { files: ["src/features/*/{rules,schema,types}.ts"], rules: { "no-restricted-imports": ["error", { patterns: [database, screen] }] } },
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

- Who may use whom goes one way: `routes.ts` uses the service, `service.ts` uses the rules and the queries, and only `queries.ts` reaches the
  database. `rules.ts` uses only `types.ts`, and nothing imports `routes.ts` but the server.
- A feature never reaches into another feature's files, but for its `types.ts`. What both need moves to `src/lib/`.
- `package.json` has the scripts `start`, `typecheck` (`tsc --noEmit`) and `format` (`prettier --write .`). For development: typescript 6.0.3,
  @types/bun 1.4.3 (with `"types": ["bun"]` in `tsconfig.json`), prettier 3.10.3.

## Kind: mobile

An app for phones with Expo (React Native, Expo Router) and TypeScript, run and installed with Bun. Settings of the tools lie at the root.

| Where | What belongs there |
| --- | --- |
| `src/app/` | Addresses only: `_layout.tsx`, `index.tsx`, `jobs/[id].tsx`, `+not-found.tsx`. Each one shows a screen of a feature and hands it what stands in the address; it holds no rule of the business. Every file here becomes an address, so nothing else lies here |
| `src/features/<name>/` | One thing people do or manage, such as `job-listings`: `screens/` (a whole screen: asks a hook, shows loading, failed, empty and the data), `components/` (its parts), `hooks/` (`use-job-listings.ts`: reads and saves through `queries.ts` and keeps what the screen shows), `queries.ts` (all that is read and saved), `rules.ts` (decisions, without a screen), `schema.ts` (checks what comes in: a form, an answer of the server, what was stored), `types.ts`. Only the files it needs |
| `src/components/ui/` | Small parts with no knowledge of the business: a button, a field, a dialog |
| `src/components/layout/` | The frame around the screens: header, tabs, safe area |
| `src/hooks/` | Hooks two or more features use: the colours of light or dark, whether there is a connection. Never one that reads data |
| `src/lib/` | Helpers two or more features use: dates, money. Plain TypeScript without a screen or a phone, so a rule may use them. Never a rule of one feature |
| `src/services/` | The way out of the app, and the only one: `api.ts` (the client that calls the server, with its address and the sign-in), `storage.ts` (what stays on the phone). It knows no feature |
| `src/styles/` | `tokens.ts`: the one place for colours, type and spacing, light and dark |
| `src/types/` | Types of packages that bring none |
| `test/unit/` | Tests, in the same folders as what they test below `src/` |
| `scripts/` | Programs a person or CI starts by hand, `preview.ts` among them |
| `assets/` | Pictures, fonts and icons |

- Who may use whom goes one way: `src/app/` uses features, features use `src/components/`, `src/hooks/`, `src/lib/` and `src/services/`, never the
  other way round.
  - A feature never reaches into another feature's files, but for its `types.ts`. What both need moves to `src/lib/`, `src/hooks/` or
    `src/components/ui/`; two features on one screen are put together in `src/app/`.
  - Of a feature only `queries.ts` uses `src/services/`, and only a hook uses `queries.ts`. A screen asks the hook and hands the data to a
    component; a component takes what it shows, and what a press does, as props.
  - `fetch`, `localStorage` and every package that stores or calls (`expo-secure-store`, `expo-sqlite`, `axios`) are used in `src/services/` only.
    A package of that sort that is new joins the list `outside` in `eslint.config.mjs`.
  - `queries.ts`, `rules.ts`, `schema.ts` and `types.ts` know no screen, no React, no React Native and no Expo, so a test needs nothing but the
    values. The last three know no storage and no network either.
  - A hook that saves checks what came in (`schema.ts`), asks `rules.ts`, saves through `queries.ts`, and does no more.
- A file for one platform (`storage.native.ts`, `map.web.tsx`) always has one of the same name without it beside it (`storage.ts`, `map.tsx`):
  that is the one the type check and lint read. It is used without the ending: `@/services/storage`.
- The server's address is `process.env.EXPO_PUBLIC_API_URL`, written out like that and read in `src/services/api.ts` only. Whoever has the app can
  read every `EXPO_PUBLIC_` value: never a key or a password.
- `deploy.preview` in `.aidlc/project.json` starts `scripts/preview.ts`, the web version of the app. That is how people and the checks open it, so it comes with the first screen.
- `package.json` has `"main": "expo-router/entry"` and the scripts `start` (`expo start`), `build` (`tsc --noEmit && expo export --platform web`),
  `preview` (`bun scripts/preview.ts`), `lint` (`eslint .`) and `format` (`prettier --write .`). `.gitignore` names `node_modules/`, `dist/`,
  `.expo/` and `expo-env.d.ts`.
- `app.json` has the app's name, a `scheme`, `"userInterfaceStyle": "automatic"`, `"plugins": ["expo-router"]`, `android.package`, and
  `"web": { "bundler": "metro", "output": "single" }`. `tsconfig.json` extends `expo/tsconfig.base` and has `"strict": true`,
  `"types": ["bun"]` and the path `@/*` for `./src/*`.
- `eslint.config.mjs` is this file, word for word, so that lint refuses what goes the wrong way; a project may add to it, never take out:

```js
import { existsSync, readdirSync } from "node:fs";
import expo from "eslint-config-expo/flat.js";

// Which part of the code may use which: docs/structure.md, "Who may use whom".
const at = "./src/features";
const names = existsSync(at) ? readdirSync(at, { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name) : [];
const [components, hooks, lib, services, styles] = ["components", "hooks", "lib", "services", "styles"].map((f) => `./src/${f}`);
const zones = [
  { target: at, from: "./src/app", message: "A feature never uses src/app/." },
  { target: [components, hooks, lib, services, styles], from: [at, "./src/app"], message: "Shared code knows no feature." },
  { target: ["./src/app", components, hooks, lib, styles], from: services, message: "Only queries.ts of a feature uses storage and the network." },
  { target: [lib, services], from: [components, hooks, styles], message: "Helpers and services know no screen." },
  ...names.flatMap((name) => {
    const own = `${at}/${name}`, all = readdirSync(own);
    const but = (...parts) => all.filter((f) => !parts.includes(f.split(".")[0])).map((f) => `${own}/${f}`);
    const only = (...parts) => all.filter((f) => parts.includes(f.split(".")[0])).map((f) => `${own}/${f}`);
    return [
      { target: own, from: at, except: [`./${name}`, ...names.map((other) => `./${other}/types.ts`)], message: "Of another feature only types.ts may be used." },
      { target: but("queries"), from: services, message: "Only queries.ts of a feature uses storage and the network." },
      { target: ["./src/app", ...but("queries", "hooks")], from: only("queries"), message: "A screen reads and saves through a hook of the feature." },
      { target: only("components", "hooks"), from: only("screens"), message: "A screen uses components and hooks, never the other way round." },
      { target: only("queries", "rules", "schema", "types"), from: [...only("screens", "components", "hooks"), components, hooks, styles], message: "Data and decisions know no screen." },
      { target: only("rules", "schema", "types"), from: but("rules", "schema", "types"), message: "Decisions know only values." },
    ];
  }),
];
// Packages for storage and the network: one the project adds joins this list.
const outside = {
  regex: "^(axios|ky|firebase|@(supabase|react-native-firebase|react-native-async-storage)|react-native-mmkv|expo/fetch|expo-(file-system|secure-store|sqlite))(/|$)",
  message: "Storage and the network are used in src/services/ only.",
};
const phone = { regex: "^(react|react-dom|expo)(/|$)|^(react-native|expo-|@expo/|@react-native|@react-navigation/)", message: "This file knows no screen and no phone." };
// `import()` and `require()` of a package: no-restricted-imports does not see them.
const late = ({ regex, message }) => {
  const named = `value=/${regex.replaceAll("/", "\\x2F")}/`;
  return { selector: `ImportExpression[source.${named}], CallExpression[callee.name="require"][arguments.0.${named}]`, message };
};
const calls = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "localStorage", "sessionStorage", "indexedDB"];

const config = [
  { ignores: ["dist/**", ".expo/**"] },
  ...expo,
  { rules: { "import/no-restricted-paths": ["error", { zones }] } },
  {
    files: ["src/**"],
    ignores: ["src/services/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [outside] }],
      "no-restricted-syntax": ["error", late(outside)],
      "no-restricted-globals": ["error", ...calls.map((name) => ({ name, message: outside.message }))],
      "no-restricted-properties": [
        "error",
        ...["window", "globalThis", "self", "global"].flatMap((object) => calls.map((property) => ({ object, property, message: outside.message }))),
      ],
    },
  },
  {
    files: ["src/lib/**", "src/features/*/{queries,rules,schema,types}{,.*}.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [outside, phone] }], "no-restricted-syntax": ["error", late(outside), late(phone)] },
  },
];
export default config;
```

- The app is checked in a browser: a part that only a phone has, such as the camera, gets a plain answer there instead of an error.
- `bun test` cannot load React Native. A decision lies in `rules.ts` and is tested there; what a screen shows is proven by the states of screens.json.
- These versions are known to work together: expo 58.1.5, expo-router 58.1.2, expo-constants 58.0.16, expo-linking 58.0.18, expo-status-bar 58.0.6,
  @expo/metro-runtime 58.0.19, react and react-dom 19.3.0, react-native 0.88.2, react-native-web 0.21.4, react-native-safe-area-context 5.11.1,
  react-native-screens 4.31.0; for development typescript 6.0.3, @types/bun 1.4.3, @types/react 19.2.0, eslint 9.39.5, eslint-config-expo 58.0.4,
  prettier 3.10.3. Another Expo package has to be the version made for Expo 58.

## Kind: flutter

An app for phones with Flutter and Dart, laid out as most Flutter apps with a clean architecture are: a folder for each feature, and in it
`data`, `domain` and `presentation`. Settings of the tools lie at the root.

| Where | What belongs there |
| --- | --- |
| `lib/main.dart` | Makes the repositories, gives them to the app and starts it. Nothing else |
| `lib/app/` | `app.dart` (theme and router), `routes.dart` (the addresses), `router.dart` (which page stands at which address, and which cubit it gets), `app_shell.dart` (the navigation around the pages), `example_data.dart` |
| `lib/features/<name>/domain/` | What the feature is about, without a screen, a phone or an API: `entities/` (`job.dart`), `repositories/` (`job_repository.dart`: what can be read and saved, as an `abstract interface class`), `usecases/` (`filter_jobs.dart`: one decision each) |
| `lib/features/<name>/data/` | `repositories/` (`job_repository_impl.dart`: reads and saves), `models/` (`job_model.dart`: an entity as the API or the phone writes it), `datasources/` only when one repository reads from two places |
| `lib/features/<name>/presentation/cubit/` | `job_listings_cubit.dart` and `job_listings_state.dart`: what the page shows now, and what a person can do |
| `lib/features/<name>/presentation/pages/` | `job_listings_page.dart`: one whole screen each. It shows the state of its cubit |
| `lib/features/<name>/presentation/widgets/` | The parts of those pages. They get values and functions, never a cubit |
| `lib/core/theme/` | `app_colors.dart`, `app_spacing.dart`, `app_theme.dart`: the one place for colours, type and spacing, light and dark |
| `lib/core/widgets/` | Small parts with no knowledge of the business: a button, a field, a message |
| `lib/core/network/`, `lib/core/error/`, `lib/core/utils/` | The one client of the API; the failure people can read; helpers two or more features use. Never a rule of one feature |
| `lib/l10n/` | The texts, only when the app speaks more than one language |
| `test/` | Tests, in the same folders as what they test below `lib/`, each named `<file>_test.dart`; `fakes/` holds the stand-ins for repositories |
| `integration_test/` | Tests that use the app on a phone or an emulator. Only when there is one |
| `assets/` | Pictures, fonts and icons |
| `tool/` | Programs a person or CI starts by hand, `preview.ts` among them |
| `android/`, `web/` | Made by `flutter create` |

- File and folder names: `snake_case`

Who may use whom goes one way: a page uses its cubit, the cubit uses the domain, the data does what the domain asks for. This table says it
exactly; `<name>` is the feature a file itself lies in, `<other>` any other one. `test/architecture_test.dart` reads it and refuses the rest.

| File in | May import | Never imports |
| --- | --- | --- |
| every file | `package:collection/`, `package:equatable/`, `package:intl/`, `package:meta/`, `dart:async`, `dart:collection`, `dart:convert`, `dart:core`, `dart:math`, `dart:typed_data` | `package:flutter/material.dart`, `package:flutter/cupertino.dart` |
| `lib/features/<name>/domain/` | `lib/features/<name>/domain/`, `lib/features/<other>/domain/entities/`, `lib/core/error/`, `lib/core/utils/` | `package:`, `dart:` |
| `lib/features/<name>/data/` | `lib/features/<name>/data/`, `lib/features/<name>/domain/`, `lib/features/<other>/domain/entities/`, `lib/core/network/`, `lib/core/error/`, `lib/core/utils/` | `package:flutter/widgets.dart`, `package:material_ui/`, `package:cupertino_ui/`, `dart:ui`, `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `package:http/`, `package:dio/` |
| `lib/features/<name>/presentation/cubit/` | `lib/features/<name>/presentation/cubit/`, `lib/features/<name>/domain/`, `lib/features/<other>/domain/entities/`, `lib/core/error/`, `lib/core/utils/`, `package:bloc/`, `package:bloc_concurrency/`, `package:rxdart/` | `package:`, `dart:` |
| `lib/features/<name>/presentation/pages/` | `lib/features/<name>/presentation/`, `lib/features/<name>/domain/entities/`, `lib/features/<other>/domain/entities/`, `lib/core/error/`, `lib/core/theme/`, `lib/core/utils/`, `lib/core/widgets/`, `lib/l10n/` | `package:go_router/`, `dart:io`, `dart:html`, `dart:js_interop`, `package:web/`, `package:web_socket_channel/`, `package:http/`, `package:dio/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:path_provider/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar`, `package:firebase_`, `package:cloud_firestore/`, `package:supabase` |
| `lib/features/<name>/presentation/widgets/` | `lib/features/<name>/presentation/widgets/`, `lib/features/<name>/domain/entities/`, `lib/features/<other>/domain/entities/`, `lib/core/theme/`, `lib/core/utils/`, `lib/core/widgets/`, `lib/l10n/` | `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `dart:io`, `dart:html`, `dart:js_interop`, `package:web/`, `package:web_socket_channel/`, `package:http/`, `package:dio/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:path_provider/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar`, `package:firebase_`, `package:cloud_firestore/`, `package:supabase` |
| `lib/core/theme/`, `lib/core/widgets/` | `lib/core/theme/`, `lib/core/widgets/`, `lib/core/utils/`, `lib/l10n/` | `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `dart:io`, `dart:html`, `dart:js_interop`, `package:web/`, `package:web_socket_channel/`, `package:http/`, `package:dio/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:path_provider/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar`, `package:firebase_`, `package:cloud_firestore/`, `package:supabase` |
| `lib/core/network/` | `lib/core/network/`, `lib/core/error/`, `lib/core/utils/` | `package:flutter/widgets.dart`, `package:material_ui/`, `package:cupertino_ui/`, `dart:ui`, `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar` |
| `lib/core/error/`, `lib/core/utils/` | `lib/core/error/`, `lib/core/utils/` | `package:flutter/`, `package:material_ui/`, `package:cupertino_ui/`, `dart:ui`, `dart:io`, `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `dart:html`, `dart:js_interop`, `package:web/`, `package:web_socket_channel/`, `package:http/`, `package:dio/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:path_provider/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar`, `package:firebase_`, `package:cloud_firestore/`, `package:supabase` |
| `lib/l10n/` | `lib/l10n/` | |
| `lib/app/`, `lib/main.dart` | `lib/app/`, `lib/core/`, `lib/features/`, `lib/l10n/` | |

- A feature never reaches into another one but for its `domain/entities/`. Where two features meet, `router.dart` hands the page a function:
  `JobListingsPage(onSave: ...)`. So a page knows no address and no other feature. What both need moves to `lib/core/`.
- A use case is written when there is a decision to make. A cubit that only reads a list asks the repository; no class that only passes a call on.
- State is a `Cubit` of `flutter_bloc`, with one `sealed` state class: loading, failed, loaded. A page is one `switch` over it, so none can be
  forgotten. `BlocProvider` in `router.dart` makes the cubit and closes it; after an `await` a cubit asks `isClosed` before it emits.
- Whatever fails in `data/` leaves it as an `AppException` with a sentence for people: a call and a read or write of the store stand inside the
  `try`, and what no `on` names is caught too, or the page loads for ever. Only the API client uses `http`; only `data/` uses the phone's store. Small things are kept as JSON with `SharedPreferencesAsync`, never a password or a token. Many records that are searched need
  `sqflite`, which has no web version: the preview then gets another implementation of the repository, chosen in `main.dart`.
- Material comes from `package:material_ui/material_ui.dart`. `package:flutter/material.dart` is deprecated, and the parts of the two do not fit together.
- A widget reads colours and type from `Theme.of(context)` and distances from `AppSpacing`, never a value of its own. Pictures and fonts are files
  no agent can write: icons are `Icons`, the font is the phone's own, and a text holds no emoji (the preview would look for it on the internet).
- Before the first file the engine runs `flutter create --empty --platforms=android,web --org <org> --project-name <name> .`. From it come `android/`,
  `web/`, `.metadata`, `.gitignore`, `pubspec.yaml`, `analysis_options.yaml`, `lib/main.dart` and `README.md`. Of `android/` and `web/` only the app's name and what a
  request needs is changed; an app that uses an API needs `<uses-permission android:name="android.permission.INTERNET"/>` in
  `android/app/src/main/AndroidManifest.xml`. `pubspec.lock` is in git and is written by `flutter pub get`, never by hand.
- `pubspec.yaml` has `publish_to: none`, `sdk: ^3.14.0`, `flutter: ">=3.50.2"`, `uses-material-design: true` and `flutter_web_plugins` from the SDK.
  `analysis_options.yaml` includes `package:flutter_lints/flutter.yaml`, leaves out `android/**`, `build/**` and `web/**`, sets `strict-casts`,
  `strict-inference` and `strict-raw-types` to true under `analyzer: language:`, and adds the rules `always_use_package_imports` and
  `prefer_single_quotes`. `.gitignore` names `.dart_tool/`, `.flutter-plugins-dependencies`, `.idea/`, `*.iml`, `/build/`, `/coverage/`, `*.jks`,
  `*.keystore` and `/android/key.properties`.
- The commands are `dart format .`, `flutter analyze`, `flutter test`, `flutter build apk` and `flutter build web --no-web-resources-cdn`. Addresses and
  switches are given to a build with `--dart-define=API_URL=...` and read with `String.fromEnvironment`; the API client adds the `/` at the end
  of the address when it is missing, or `resolve` drops its last part. What is given that way can be read by anyone who
  has the app: never a secret.
- The preview is the web version, started by `tool/preview.ts`, and it comes with the first screen. The browser that checks it has no internet and sees only
  a canvas, so three things have to be there: `--no-web-resources-cdn` puts the renderer (CanvasKit) and the font Roboto into the build;
  `main.dart` calls `usePathUrlStrategy()` before `runApp`, so that `/saved` is an address; and right after `runApp` it says
  `if (kIsWeb) SemanticsBinding.instance.ensureSemantics();`, which writes the texts and buttons into the page.
  Every button without a text has a `tooltip`, and every field a `labelText`: that is how they are found. A part that only a phone has, such as the
  camera, gets a plain answer there instead of an error.
- The preview shows invented data. `tool/preview.ts` builds with `--dart-define=EXAMPLE_DATA=true`; `main.dart` reads that with
  `bool.fromEnvironment('EXAMPLE_DATA')` and then gives the API client the `MockClient` (`package:http/testing.dart`) that
  `lib/app/example_data.dart` makes. Without it the app uses the API, never invented data.
- A locked test lies in `test/acceptance/` and imports the app as `package:<name>/app/app.dart`; a new app gets its name from that import, so it is the same
  in every locked test. It starts the whole app, `await tester.pumpWidget(App(...))` and `pumpAndSettle()`, and gives `App` a stand-in for each
  repository, written in the test itself after the interface that spec.md names: no network and no store of a phone takes part. It finds
  things by the words a person reads.
- A use case, a repository and a cubit are tested with values and a fake, a page with `testWidgets`. No golden pictures: they are files no agent
  can write, and they differ from one computer to the next. What a page looks like is proven by the states of screens.json in the preview.
- `test/architecture_test.dart` is this file, word for word; a project may add to it, never take out:

```dart
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

final _span = RegExp('`([^`]+)`');
final _directive = RegExp(
  r'(?:^|;)\s*(?:import|export|part)\s[^;]*(?=;)',
  multiLine: true,
);
final _quoted = RegExp(r'''['"]([^'"]+)['"]''');
final _look = RegExp(r'\bColors\.|\bColor\(|\bColor\.from|\bfontSize:');

List<String> _spans(String cell) => [
  for (final match in _span.allMatches(cell)) match[1]!,
];

/// `<name>` is the feature the file itself lies in, `<other>` is any feature.
bool _under(String path, String place, {String feature = '[^/]+'}) {
  final pattern = place
      .replaceAll('<name>', feature)
      .replaceAll('<other>', '[^/]+');
  return RegExp('^$pattern').hasMatch(path);
}

/// Reads "Who may use whom" in docs/structure.md, the table with three columns,
/// and gives one line for each thing in the lib/ of [root] that breaks it.
List<String> brokenRules(
  Directory root, {
  required String package,
  required String structure,
}) {
  final rows = [
    for (final line in structure.split('\n'))
      if (line.split('|') case ['', final from, final uses, final never, _])
        (from: from.trim(), uses: _spans(uses), never: _spans(never)),
  ];
  final every = rows.where((row) => row.from == 'every file').single;
  final broken = <String>[];
  final files = Directory('${root.path}/lib').listSync(recursive: true);
  for (final file in files.whereType<File>()) {
    if (!file.path.endsWith('.dart')) continue;
    final path = file.path
        .substring(root.path.length + 1)
        .replaceAll(r'\', '/');
    final row = rows
        .where((row) => _spans(row.from).any((from) => _under(path, from)))
        .firstOrNull;
    if (row == null) {
      broken.add('$path lies in no folder of the table');
      continue;
    }
    final feature = RegExp('^lib/features/([^/]+)/').firstMatch(path)?[1] ?? '';
    final code = file
        .readAsLinesSync()
        .where((line) => !line.trimLeft().startsWith('//'))
        .join('\n');
    for (final directive in _directive.allMatches(code)) {
      for (final quoted in _quoted.allMatches(directive[0]!)) {
        final uri = quoted[1]!;
        final own = uri.startsWith('package:$package/')
            ? uri.replaceFirst('package:$package/', 'lib/')
            : uri.contains(':')
            ? null
            : Uri.parse(path).resolve(uri).path;
        final allowed = own != null
            ? row.uses.any((place) => _under(own, place, feature: feature))
            : !every.never.any(uri.startsWith) &&
                  (every.uses.any(uri.startsWith) ||
                      !row.never.any(uri.startsWith));
        if (!allowed) broken.add('$path may not use $uri');
      }
    }
    if (!path.startsWith('lib/core/theme/') && _look.hasMatch(code)) {
      broken.add('$path has a colour or a type size of its own');
    }
  }
  return broken;
}

void main() {
  test('every file of lib/ uses only what docs/structure.md allows', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final name = RegExp(r'^name:\s*(\w+)', multiLine: true).firstMatch(pubspec);
    final structure = File('docs/structure.md').readAsStringSync();
    expect(
      brokenRules(Directory('.'), package: name![1]!, structure: structure),
      isEmpty,
    );
  });
}
```

- These versions were the newest on 31 December 2026, and their own limits fit each other: Flutter 3.50.4 with Dart 3.14.4; bloc 9.2.3,
  equatable 3.0.0, flutter_bloc 9.1.4, go_router 18.2.1, http 1.7.0, material_ui 1.14.0, shared_preferences 2.5.6; for development
  flutter_lints 6.0.0. sqflite 2.4.8 only when needed. `android/` needs JDK 17 and Gradle 9.5.0, as `flutter create`
  writes it. The Android Gradle Plugin it writes is 9.3.1, whose lint stops on Java 17: `android/settings.gradle.kts` gets 9.3.3 instead.

## Kind: kotlin

An app for Android phones in Kotlin with Jetpack Compose: one Gradle module, features first, and in each feature the three layers most
Android apps have: `data`, `domain` and `presentation`. Settings of the tools lie at the root.

| Where | What belongs there |
| --- | --- |
| `app/src/main/java/<com>/<owner>/<app>/MainActivity.kt`, `app/src/main/java/<com>/<owner>/<app>/<App>Application.kt` | Where Android starts the app: the one activity shows the navigation in the theme, the application carries `@HiltAndroidApp`. Nothing else |
| `app/src/main/java/<com>/<owner>/<app>/navigation/` | `Routes.kt` (one `@Serializable` route for each screen) and `AppNavigation.kt` (which screen a route shows, and the bar with the tabs) |
| `app/src/main/java/<com>/<owner>/<app>/feature/<name>/domain/` | One thing people do or manage, such as `joblistings`, without a phone: `model/` (what it is, and decisions as plain functions), `repository/` (interfaces: what can be read and saved), `usecase/` (one task each, `AddNoteUseCase.kt`) |
| `app/src/main/java/<com>/<owner>/<app>/feature/<name>/data/` | Where it comes from: `repository/` (`NoteRepositoryImpl.kt`), `remote/` (the Retrofit interface and what the API sends, `QuoteApi.kt`, `QuoteDto.kt`), `mapper/` (from a row or an answer to a model) |
| `app/src/main/java/<com>/<owner>/<app>/feature/<name>/presentation/` | `NotesScreen.kt`, `NotesViewModel.kt`, `NotesUiState.kt`; parts of a screen in `components/` |
| `app/src/main/java/<com>/<owner>/<app>/core/domain/` | Models and interfaces two or more features need, with the same folders as a feature's `domain/` |
| `app/src/main/java/<com>/<owner>/<app>/core/data/` | What fulfils the interfaces of `core/domain/` |
| `app/src/main/java/<com>/<owner>/<app>/core/database/` | Room: `AppDatabase.kt`, and an entity and a DAO for each table |
| `app/src/main/java/<com>/<owner>/<app>/core/network/` | What every call to an API shares: errors, sign-in |
| `app/src/main/java/<com>/<owner>/<app>/di/` | Hilt modules: `DatabaseModule.kt`, `NetworkModule.kt`, `RepositoryModule.kt` |
| `app/src/main/java/<com>/<owner>/<app>/ui/theme/` | `Color.kt`, `Type.kt`, `Spacing.kt`, `Theme.kt`: the one place for colours, type and spacing, light and dark |
| `app/src/main/java/<com>/<owner>/<app>/ui/components/` | Small parts with no knowledge of the business: a button, a message, a dialog |
| `app/src/main/res/` | Texts (`values/strings.xml`), pictures and the icon, as XML. No layouts |
| `app/src/test/java/<com>/<owner>/<app>/` | Tests, in the same packages as what they test, and `ArchitectureTest.kt` |
| `app/src/test/resources/` | `robolectric.properties` |
| `app/build.gradle.kts` | How the app is built, and the packages it uses |
| `test/acceptance/` | Locked tests, run with the app's own unit tests |
| `gradle/` | `libs.versions.toml`, the one place for versions, and `wrapper/gradle-wrapper.properties` |
| `docs/` | `structure.md`, `product/` when the project has a product plan, and `decisions/`: a short file for a technical choice that is hard to undo. Only when there is one |

- File and folder names: `Kotlin`
- A file is named after the class or the screen in it (`NotesScreen.kt`), a package is one word in lower-case letters (`joblistings`).
  Only the folders a feature needs: one without an API has no `remote/`.
- The package of the code, and with it `namespace`, has three parts (`com.acme.jobs`). A name with more, such as `id.co.acme.jobs`, is only the
  `applicationId`: that is the one the phone and the store know.

Who may use whom goes one way: screen, ViewModel, use case, repository, database or API. This table says it exactly, and
`ArchitectureTest.kt` reads it and refuses the rest, whether a name is imported or written out in full.

| File in | May import | Never imports |
| --- | --- | --- |
| every file | `kotlin`, `kotlinx.coroutines`, `java.io.IOException`, `java.math`, `java.text`, `java.time`, `java.util`, `javax.inject` | |
| `feature.<name>.domain` | `feature.<name>.domain`, `core.domain` | `*` |
| `feature.<name>.data` | `feature.<name>.data`, `feature.<name>.domain`, `core`, `R` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3` |
| `feature.<name>.presentation.<other>ViewModel`, `feature.<name>.presentation.<other>.<other>ViewModel` | `feature.<name>.presentation`, `feature.<name>.domain`, `core.domain` | `androidx.compose`, `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `feature.<name>.presentation` | `feature.<name>.presentation`, `feature.<name>.domain.model`, `core.domain.model`, `ui`, `R` | `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `core.domain` | `core.domain` | `*` |
| `core.data` | `core`, `R` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3` |
| `core.database` | `core.database` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3`, `retrofit2`, `okhttp3` |
| `core.network` | `core.network`, `BuildConfig` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3`, `androidx.room`, `androidx.sqlite`, `android.database` |
| `ui` | `ui`, `R` | `androidx.lifecycle`, `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `navigation` | `navigation`, `feature.<other>.presentation`, `ui`, `R` | `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `di` | `di`, `feature.<other>.data`, `feature.<other>.domain`, `core`, `BuildConfig` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3` |
| `MainActivity` | `navigation`, `ui`, `R` | `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `<other>Application` | `R`, `BuildConfig` | `androidx.compose`, `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `retrofit2`, `okhttp3`, `io.ktor` |

A name stands for itself and all below it; this app's own packages are written without `com.example.app` in front. `<name>` is the feature the
file itself lies in, `<other>` any one name. The first row that fits the file's package and name holds, together with `every file`. A package of
this app that the row does not list is refused; a library only when the last column names it, where `*` is each one the two rows do not allow.

- A feature never reaches into another feature. What both need moves to `core/domain/`, `core/data/` or `ui/components/`.
- A use case is there when it decides something or joins two repositories. One that would only pass a call on is left out: the ViewModel
  calls the repository interface itself.
- A ViewModel has one `uiState: StateFlow` and functions the screen calls. `NotesScreen` takes it with `hiltViewModel()` and reads it with
  `collectAsStateWithLifecycle()`; `NotesContent` beside it takes only the state and functions, so a test and a preview can show it.
- What fails in `data/`, a call or a save, comes back as a result the ViewModel puts in the state, and the screen says it: nothing thrown there
  may close the app. What a person typed is cleared once it is saved, never before.
- A screen without a lazy list scrolls (`verticalScroll`), so nothing is out of reach on a small phone or with large type. A control says what it
  acts on ("Delete Milk", not "Delete"), and the title of a screen or a part is a heading (`semantics { heading() }`).
- The address of the API is a `buildConfigField` in `app/build.gradle.kts`, read as `BuildConfig.API_URL` in `di/` or `core/network/`. Whoever has the
  app can read it: never a secret, there or in the code.
- Hilt puts the parts together: `@Inject constructor` on a class, `@Binds` from an interface to its `Impl`, `@Provides` for Room and Retrofit.
- `@Database` has `exportSchema = false`. A table changes with a higher `version` and a migration, never with `fallbackToDestructiveMigration`. A text on a screen is in `strings.xml`.
- `ArchitectureTest.kt` is this file, word for word but for its first line, and reads the table from `docs/structure.md`; a project may add to
  it, never take out:

```kotlin
package com.example.pocket

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Reads the table "File in, May import, Never imports" in docs/structure.md and refuses every source file that goes another way. */
class ArchitectureTest {
    private class Row(val from: List<String>, val uses: List<String>, val never: List<String>)

    private val app = ArchitectureTest::class.java.name.substringBeforeLast(".")
    private val rows = File("../docs/structure.md").readLines()
        .dropWhile { !it.startsWith("| File in |") }.drop(2).takeWhile { it.startsWith("|") }
        .map { line -> line.split("|").map { cell -> Regex("`([^`]+)`").findAll(cell).map { it.groupValues[1] }.toList() } }
        .map { Row(it[1], it[2], it[3]) }
    private val every = rows.single { it.from.isEmpty() }

    private val notCode = Regex(""""{3}[\s\S]*?"{3}|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])+'|/\*[\s\S]*?\*/|//[^\n]*""")
    private val packageLine = Regex("""^\s*package\s+([\w.]+).*""", RegexOption.MULTILINE)
    private val importLine = Regex("""(?:^|;)\s*import\s+(?:static\s+)?(\w+\.[\w.]*\w)""", RegexOption.MULTILINE)

    // A value may be called org or com (`org.name`), so behind those a class has to follow.
    private val fullName = Regex(
        """(?<![\w.])(?:(?:${Regex.escape(app)}|androidx?|dagger|kotlinx|okhttp3|retrofit2)\.[\w.]*\w|""" +
            """(?:com|dev|io|java|me|net|org)\.(?:[a-z]\w*\.)+[A-Z][\w.]*)""",
    )
    private val ownLook = Regex(
        """\bColor\(\s*(?:red\b|\d)|\d\.(?:sp|em)\b|""" +
            """\bColor\.(?:Black|DarkGray|Gray|LightGray|White|Red|Green|Blue|Yellow|Cyan|Magenta|hsl|hsv)\b""",
    )

    /** Whether a name is one of these or lies below it: `<name>` is the file's own feature, `<other>` any one name, `*` everything. */
    private fun List<String>.hold(name: String, feature: String = "[a-z0-9]+") = any {
        val place = it.replace(".", "\\.").replace("*", ".*").replace("<name>", feature).replace("<other>", "[A-Za-z0-9]+")
        Regex("$place(\\..*)?").matches(name)
    }

    private fun problems(path: String, text: String): List<String> {
        val code = text.replace(notCode, " ").replace("`", "")
        val place = packageLine.find(code)?.groupValues?.get(1).orEmpty()
        val name = path.substringAfterLast("/")
        val file = "$place.${name.substringBefore(".")}".removePrefix("$app.")
        val feature = Regex("""feature\.([a-z0-9]+)\..*""").matchEntire(file)?.groupValues?.get(1).orEmpty()
        val row = rows.firstOrNull { it.from.hold(file) } ?: return listOf("$path lies in no package of the table")
        val body = code.replace(packageLine, "")
        val used = importLine.findAll(body).map { it.groupValues[1] } + fullName.findAll(body).map { it.value }
        val wrong = used.distinct().filterNot {
            if (it.startsWith("$app.")) {
                row.uses.hold(it.removePrefix("$app."), feature)
            } else {
                !every.never.hold(it) && ((every.uses + row.uses).hold(it) || !row.never.hold(it))
            }
        }
        val problems = wrong.map { "$path may not use $it" }.toMutableList()
        if (!path.endsWith("/${place.replace(".", "/")}/$name")) problems += "$path is not in the folder of its package"
        if (!file.startsWith("ui.theme.") && ownLook.containsMatchIn(body)) problems += "$path has a colour or a text size of its own"
        return problems
    }

    @Test
    fun everyFileUsesOnlyWhatItMay() {
        val files = File("src").walk().filter { it.extension == "kt" || it.extension == "java" }
            .map { it.invariantSeparatorsPath to it.readText() }
            .filterNot { (path, _) -> path.startsWith("src/test") || path.startsWith("src/androidTest") }.toList()
        assertTrue("No source file below ${File("src").absolutePath}", files.isNotEmpty())
        assertEquals("", files.flatMap { (path, text) -> problems(path, text) }.joinToString("\n"))
    }
}
```

- `app/build.gradle.kts` has these parts beside its `plugins`, `spotless` and `dependencies`, with the project's own name for `com.example.pocket`:

```kotlin
android {
    namespace = "com.example.pocket"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.example.pocket"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "API_URL", "\"https://api.example.com/\"")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    testOptions.unitTests.isIncludeAndroidResources = true

    // The locked tests lie at the root of the project and run with the app's own unit tests.
    sourceSets.named("test") { kotlin.directories += "../test/acceptance" }
}

// The Android that the tests run on. Gradle fetches it like any library, so that Robolectric fetches nothing while the tests run.
val robolectricSdk = configurations.create("robolectricSdk") {
    isTransitive = false
    isCanBeConsumed = false
}

class RobolectricJar(@get:Classpath val jar: FileCollection) : CommandLineArgumentProvider {
    override fun asArguments() = listOf("-Drobolectric.dependency.dir=${jar.singleFile.parent}")
}

tasks.withType<Test>().configureEach {
    maxHeapSize = "1536m"
    jvmArgumentProviders += RobolectricJar(robolectricSdk)
    // ArchitectureTest reads these files as text, so a change of them has to run the tests again.
    inputs.files("../docs/structure.md", "src").withPathSensitivity(PathSensitivity.RELATIVE)
    // What Robolectric asks for on Java 17: https://robolectric.org/getting-started/
    jvmArgs(
        listOf("java.lang", "java.util", "java.io", "java.net", "java.security", "java.text", "jdk.internal.access")
            .map { "--add-opens=java.base/$it=ALL-UNNAMED" } +
            listOf(
                "--add-opens=java.desktop/java.awt.font=ALL-UNNAMED",
                "--add-opens=jdk.compiler/com.sun.tools.javac.api=ALL-UNNAMED",
            ),
    )
}
```

- `dependencies` names what the last line of this list names. Hilt's and Room's compiler go in `ksp(...)`, `ui-tooling` and `ui-test-manifest`
  in `debugImplementation(...)`, what tests use in `testImplementation(...)`, and the Android for the tests in
  `"robolectricSdk"(libs.robolectric.sdk35)`. The Compose BOM is a `platform(...)`, for the app and once more for the tests.
- `robolectric.properties` has `sdk=35` (the newest that runs on Java 17), `graphicsMode=NATIVE` and `qualifiers=w390dp-h844dp-xhdpi`.
  `gradle.properties` has `android.useAndroidX=true`, `roborazzi.test.record=true`, `org.gradle.jvmargs=-Xmx1536m -XX:MaxMetaspaceSize=768m`,
  `org.gradle.workers.max=2`, `kotlin.compiler.execution.strategy=in-process` and `android.builder.sdkDownload=false`.
- `AndroidManifest.xml` lies in `app/src/main/`. The icon is `res/mipmap-anydpi/ic_launcher.xml`, an `<adaptive-icon>` of two vector drawables;
  from `minSdk` 26 on no picture file is needed.
- Gradle comes from the computer (`gradle`, not `./gradlew`); its version is written in `gradle-wrapper.properties`, which Android Studio reads.
  `gradle spotlessApply` formats, `gradle spotlessCheck` checks that, `gradle lintDebug` is Android's own check, `gradle testDebugUnitTest` runs
  every test, `gradle assembleDebug` makes `app/build/outputs/apk/debug/app-debug.apk`. `.gitignore` names `build/`, `.gradle/`, `.kotlin/`,
  `.idea/` and `local.properties`.
- There is no preview in a browser: plan none, and leave `deploy` in `.aidlc/project.json` as it is. The pictures the tests make stand in its place.
- Every test runs on the computer, without a phone. A test of a screen uses `createComposeRule()` of `androidx.compose.ui.test.junit4.v2`, and
  `onRoot().captureRoboImage("build/outputs/roborazzi/notes-light.png")` leaves a picture in `app/build/outputs/roborazzi/`: one in light and one
  in dark for each screen, for whoever looks at the app. A locked test starts the whole app with `createAndroidComposeRule<MainActivity>()`.
- These versions are chosen to work together: Gradle 9.7.0, Java 17, compileSdk 37, targetSdk 36, minSdk 26. Plugins: com.android.application 9.3.3
  (it brings Kotlin: no `org.jetbrains.kotlin.android`), org.jetbrains.kotlin.plugin.compose and org.jetbrains.kotlin.plugin.serialization 2.4.21,
  com.google.devtools.ksp 2.3.16, com.google.dagger.hilt.android 2.61, io.github.takahirom.roborazzi 1.85.0, com.diffplug.spotless 8.12.0 with
  ktlint 1.8.0. Packages: androidx.compose:compose-bom 2026.09.00 (it gives material3, ui, ui-tooling, ui-tooling-preview, ui-test-junit4 and
  ui-test-manifest their version), androidx.activity:activity-compose 1.13.1, androidx.lifecycle:lifecycle-runtime-compose and
  lifecycle-viewmodel-navigation3 2.11.1, androidx.navigation3:navigation3-runtime and navigation3-ui 1.2.2,
  androidx.hilt:hilt-lifecycle-viewmodel-compose 1.4.0, com.google.dagger:hilt-android and hilt-compiler 2.61, androidx.room:room-runtime,
  room-ktx and room-compiler 2.8.5, com.squareup.retrofit2:retrofit and converter-kotlinx-serialization 3.0.0,
  org.jetbrains.kotlinx:kotlinx-coroutines-android, kotlinx-coroutines-test and kotlinx-serialization-json 1.11.0; for tests junit:junit 4.13.2,
  androidx.test.ext:junit 1.3.0, org.robolectric:robolectric 4.18.1 with org.robolectric:android-all-instrumented 15-robolectric-14663667-2-i7
  (`libs.robolectric.sdk35`), io.github.takahirom.roborazzi:roborazzi 1.85.0. A newer Compose needs compileSdk 37.1.

## Names

- File and folder names: `kebab-case`
- Names of files, folders and code are English, and short: `job-seekers`, not a piece of a sentence. What people read on a screen is in the
  project's language.
- A name says what is inside: `format-money.ts`, not `utils.ts`, `helpers2.ts` or `new-page.ts`.
- A component is written `JobCard` in `job-card.tsx`; a function starts with a verb.

## Names (flutter)

- Names of files, folders and code are English, and short: `job_seekers`, not a piece of a sentence. What people read on a screen is in the
  project's language.
- A name says what is inside: `format_money.dart`, not `utils.dart`, `helpers2.dart` or `new_page.dart`.
- A widget is written `JobCard` in `job_card.dart`; a function starts with a verb.

## Names (kotlin)

- Names of files, folders and code are English, and short: `jobseekers`, not a piece of a sentence. What people read on a screen is in the
  project's language.
- A name says what is inside: `FormatMoney.kt`, not `Utils.kt`, `Helpers2.kt` or `NewScreen.kt`.
- A composable is written `JobCard` in `JobCard.kt`; any other function starts with a verb.

## When a file is split

- Longest file: `400` lines
- One file has one concern. Split it when it holds two that change for different reasons, when a part of it is needed elsewhere, or when it
  nears the longest length. A file that is only long because it holds a list may stay whole below that length.
- Do not split ahead of need: no folder with a single re-export, no layer that only passes a call on.

## One place for colours and styles

- Every colour, type size, radius and shadow is a token in the tokens file of `src/styles/`. A component uses tokens, never a value of its own.
- The styles of a part lie beside that part, not in one sheet for the whole app.

## One place for colours and styles (flutter)

- Every colour, type size, radius and shadow stands in the files of `lib/core/theme/`. A widget uses them, never a value of its own.
- The look of a part lies in that part, not in one file for the whole app.

## One place for colours and styles (kotlin)

- Every colour, type size, radius and shadow stands in the files of `ui/theme/`. A composable uses them, never a value of its own.
- The look of a part lies in that part, not in one file for the whole app.

## Before you add something

- Look for what is there first: a component, a helper, a token, a query. Use it, or widen it where both uses stay simple.
- The same rule is written once. Two places that must agree call the same function.
