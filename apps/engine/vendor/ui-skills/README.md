# UI skills of the UI/UX Designer, pinned copies

Owner, 23 December 2026: the UI/UX Designer uses all four; unslop came on 30 December. Files unchanged; `src/antislop.ts` (`ROLE_SKILLS.designer`) names what the agent
sees them as, `test/ui-skills.test.ts` holds their checksums.

| Folder | From | Commit | License |
| --- | --- | --- | --- |
| `frontend-design` | https://github.com/anthropics/skills `skills/frontend-design` | `719bc4d770751e89b8937629f83a2f87bcdef070` | Apache-2.0 (`LICENSE.txt`) |
| `impeccable` | https://github.com/pbakaus/impeccable `.claude/skills/impeccable/reference` | `ffe5389fa7e3e17b82239604f6837ea1b15e47d6` | Apache-2.0 (`LICENSE`, `NOTICE.md`) |
| `ui-ux-pro-max` | https://github.com/nextlevelbuilder/ui-ux-pro-max-skill `src/ui-ux-pro-max/data` | `8b5fb8cac306bca82d2842e99231f3ff561955ef` | MIT (`LICENSE`) |
| `unslop` | https://github.com/heydamir/unslop `skills/unslop`, by Damir Sokolovsky (@heydamir) | `86c7e48a902b3ebab404a79489efdf16ae068773` | CC BY 4.0 (`LICENSE`; the credit stays with every copy) |
| `web-design-guidelines` | https://github.com/vercel-labs/agent-skills `skills/web-design-guidelines/references` | `18e8440f8e9eebe072fe1617bf19af957e942a97` | MIT (its README says so; the repository has no license file) |

Of unslop the Designer gets only the points on charts and stat cards and the measures of an app's frame (`PARTS` in `src/antislop.ts`): the rest does
what modern.md, antislop, Frontend Design and Impeccable already do, so its list of signs is not copied either.

Not copied, because no agent has a shell or a browser: unslop's scripts and pictures, Impeccable's launcher, detector, live mode and the playbooks built on them, and
UI/UX Pro Max's Python search (the agent searches the CSV files with Grep). To move to a newer version: read its changes first, replace
the files, then update the commit above and the checksums.
