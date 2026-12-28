import { templates } from "./templates";

/**
 * Why a project's folder could not be made, or its parts not written: the worker keeps the filled English sentence with the
 * project, and the API reads it back to its key and values for the page (`keptReason`), so a row kept before reads in the
 * page's language too. The keys are message keys of the web's catalog. Only git's own words (`{detail}`) stay as git wrote
 * them. Pure, no zod.
 */
export const KEPT_PROBLEMS = {
  "kept.noRoot": "AI-DLC projects are not set up on this server: set AIDLC_REPOS_ROOT.",
  "kept.outsideRoot": "The repository must be a folder inside the repositories root.",
  "kept.rootMissing": "The repositories root (AIDLC_REPOS_ROOT) does not exist on this server.",
  "kept.rootInApp": "The repositories root must be outside this application's repository.",
  "kept.inApp": "The target repository must be outside this application's repository.",
  "kept.folderMissing": "No folder named {name} in the repositories root.",
  "kept.moved": "The source folder moved since the project was created. Remove this project and create it again.",
  "kept.stopped": "The setup stopped before it finished. Try again, or remove the project.",
  "kept.sourceClosed": "Couldn't let the source folder take pushes to its main. Check that {app} may write to it.",
  "kept.folderTaken": "A folder named {name} is already in the projects folder, and {app} didn't make it. Remove this project and choose another name.",
  "kept.newRepo": "Couldn't make a new git repository in the projects folder.",
  "kept.noLink": "Couldn't link the new repository to GitHub.",
  "kept.copyFailed": "Couldn't copy the repository: {detail}",
  "kept.copyFailedPlain": "Couldn't copy the repository.",
  "kept.settingsNotFolder": "The repository has a .aidlc that is not a folder. Rename or remove it in the source, then try again.",
  "kept.settingsLink": "The repository's .aidlc/project.json is a link. Replace it with a file in the source, then try again.",
  "kept.settingsAdd": "Couldn't add the starter settings.",
  "kept.settingsCommit": "Couldn't commit the starter settings.",
  "kept.newNoMain": "The new repository has no main branch.",
  "kept.noMain": "The project's repository has no main branch.",
  "kept.noSettings": "The project's repository has no readable .aidlc/project.json on main.",
  "kept.gitStore": "Git could not store the new settings.",
  "kept.gitPrepare": "Git could not prepare the commit.",
  "kept.gitCommit": "Git could not make the commit.",
  "kept.mainMoved": "main changed while the parts were being written. Try again.",
} as const;
export type KeptProblem = keyof typeof KEPT_PROBLEMS;

const KEPT = templates(KEPT_PROBLEMS);
export const keptText = (key: KeptProblem, vars: Record<string, string> = {}): string => KEPT.text(key, vars);
/** The key and values of a kept sentence, or null for any other text (then it is shown as written). */
export const keptOf = KEPT.of;
