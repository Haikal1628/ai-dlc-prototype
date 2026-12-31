/**
 * Where the Software Engineer may write in a project (PRD 19.3 M-2): everywhere but the app's own settings, git's folder, the
 * locked acceptance tests and files that hold keys. `builderPaths` in `.aidlc/project.json` is no limit any more: it was
 * written when the project was made, so a request that brings another framework had nowhere to put its settings files. It
 * still says where the code was then, and an empty list written there on purpose still means that no agent changes code.
 */
export interface WriteRules { builderPaths: readonly string[]; lockedPaths: readonly string[] }

const NEVER = [".aidlc/", ".git/"];
/** Names compared without letter case: on Windows and macOS `.AIDLC/` is the same folder. */
export const underAny = (file: string, dirs: readonly string[]): boolean => {
  const f = file.toLowerCase();
  return dirs.some((d) => { const x = d.toLowerCase(); return f === x || f.startsWith(x.endsWith("/") ? x : `${x}/`); });
};
const KEYS = [/^\.env(?!.*\.(?:example|sample|template|dist|defaults?)$)/i, /\.(?:pem|key|p12|pfx|jks|keystore)$/i, /^id_(?:rsa|dsa|ecdsa|ed25519)/i, /^\.(?:netrc|pypirc|git-credentials)$/i, /^(?:credentials|secrets|service[-_]?account(?:[-_.][\w-]+)*)\.(?:json|ya?ml|toml)$/i];
/** A file that holds keys or passwords by its name; an example of one (`.env.example`, `.env.local.example`) is none. */
export const holdsKeys = (file: string): boolean => KEYS.some((k) => k.test(file.split("/").at(-1)!));

export const mayWriteCode = (file: string, at: WriteRules): boolean => at.builderPaths.length > 0 && !underAny(file, NEVER) && !/(?:^|\/)\.git(?:\/|$)/i.test(file) && !underAny(file, at.lockedPaths) && !holdsKeys(file);

/** A name of a file that usually lies at the top of a repository, as a plan writes it without a folder. */
export const topFile = (word: string): boolean => /^(?:[\w-]+(?:\.[\w-]+)*\.(?:json|toml|ya?ml|html)|[\w-]+\.(?:config|setup|worksp\w+)\.[cm]?[jt]sx?|(?:middleware|instrumentation|proxy|server|next-env\.d)\.[cm]?[jt]s|\.[a-z][\w-]*(?:rc|ignore|attributes)(?:\.\w+)?|\.env(?:\.[\w-]+)*\.(?:example|sample|template)|requirements(?:[-.]\w+)*\.txt|go\.(?:mod|sum)|manage\.py|build\.gradle(?:\.kts)?|pom\.xml|[\w-]+\.lock|Dockerfile|Gemfile|Pipfile|Makefile|Procfile|README\.md)$/.test(word);
/**
 * Words in a plan's tasks with a slash and an ending that are no file of the project to change: a web address
 * (`nextjs.org/docs/app.html`), names of tools (`Next.js/React.js`), and what an install or a build makes.
 */
export const noProjectFile = (file: string): boolean => /^(?:[\w-]+\.(?:js|org|com|io|dev|net|id|app)|dist|build|out|coverage|node_modules|\.next)\//i.test(file);
