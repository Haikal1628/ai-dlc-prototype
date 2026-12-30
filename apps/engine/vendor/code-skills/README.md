# Code skills of the Software Engineer, pinned copies

Owner, 30 December 2026. Files unchanged but for their names; `src/antislop.ts` (`ROLE_SKILLS.builder`) names what the agent sees them as,
`src/prompts.ts` (`CODE_SKILLS`) says when each is read and what wins where two disagree, `test/role-skills.test.ts` holds their checksums.

| Folder | From | Commit | License |
| --- | --- | --- | --- |
| `ponytail` | https://github.com/DietrichGebert/ponytail `skills/ponytail` (5.4.0) | `4b36f09c2754e7663f93afe1ee8b79b684e59356` | MIT (`LICENSE`) |
| `karpathy` | https://github.com/multica-ai/andrej-karpathy-skills `skills/karpathy-guidelines` | `2c606141936f1eeef17fa3043a72095b4765b9c2` | MIT (its README and the file's header say so; the repository has no license file) |
| `ecc` | https://github.com/affaan-m/ECC `skills/{api-design,error-handling,postgres-patterns,database-migrations}` | `b5aa19e15c8fd370319ea22f8d1104d42aa0af34` | MIT (`LICENSE`) |
| `mattpocock` | https://github.com/mattpocock/skills `skills/engineering/{tdd,codebase-design}/SKILL.md` | `558baad362af1352fb24c7998d758ba15ed8d581` | MIT (`LICENSE`) |
| `superpowers` | https://github.com/obra/superpowers `skills/systematic-debugging` | `522986dabe61efd8bee711a6ffe30df679cf6195` | MIT (`LICENSE`) |

Each has one job: ponytail how little code, karpathy not guessing and leaving other code alone, ecc routes, errors and PostgreSQL,
mattpocock good tests and module shape, superpowers the cause of a failure. The parts of ponytail and karpathy that double another are
not given to the agent (`PARTS` in `src/antislop.ts`).

Not copied: Matt Pocock's `tests.md` (the examples of what `tdd.md` already says), commands, hooks, sub-agents and every skill that needs a shell, because no agent has one. ECC's `backend-patterns`,
`deployment-patterns` and `docker-patterns` stay out on purpose: they bring in layers, caches and containers that ponytail and `rules/deploy.md`
rule out. To move to a newer version: read its changes first, replace the files, then update the commit above and the checksums.
