import { chatImagePath, chatWorkspacePath } from "@superset/chat/core";
import { bareWebUrl } from "@superset/shared/bare-web-url";

export interface FileReference {
	path: string;
	line?: number;
}

const LINE_ANCHOR = /#L(\d+)(?:C\d+)?(?:-L?\d+(?:C\d+)?)?$/;
const LINE_SUFFIX = /:(\d+)(?::\d+)?(?:-\d+(?::\d+)?)?$/;
const FILE_URL_ROOT = /^file:\/\/(?:localhost)?(?=\/)/i;
const SANDBOX_ROOT = /^sandbox:(?:\/\/)?\/workspace\//i;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

const LOCATION = String.raw`(?::\d+(?::\d+)?(?:-\d+(?::\d+)?)?|#L\d+(?:C\d+)?(?:-L?\d+(?:C\d+)?)?)?`;
const DIRECTORY = String.raw`(?:file://)?[^\s:\\]*/`;
const FILE_NAME = String.raw`[\w%@+().-]+`;
const BARE_EXTENSION =
	"(?:astro|bash|c|cc|cjs|conf|cpp|cs|css|csv|cts|dart|diff|ex|exs|gif|go|gql|gradle|graphql|h|hpp|html|ini|java|jpeg|jpg|js|json|jsonc|jsx|kt|kts|less|lock|log|lua|m|md|mdx|mjs|mm|mts|patch|pdf|php|plist|png|po|prisma|proto|ps1|py|rb|rs|sass|scala|scss|sh|sql|svelte|svg|swift|tf|toml|ts|tsx|txt|vue|webp|xml|yaml|yml|zig|zsh)";

/**
 * An inline-code span that names a file: any path with a directory, or a bare
 * name with a known extension, so `process.env` stays code. It also runs as an
 * NSRegularExpression and a Java Pattern: no flags, no lookbehind.
 */
export const INLINE_CODE_FILE_PATH = new RegExp(
	`(?:${DIRECTORY}${FILE_NAME}\\.[A-Za-z][A-Za-z0-9+-]{0,11}|${FILE_NAME}\\.${BARE_EXTENSION}|(?:${DIRECTORY})?(?:Dockerfile|Makefile|Gemfile|LICENSE))${LOCATION}`,
);

function decoded(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

/** The file a link in an agent's reply names, or null when it names something else. */
export function fileReferenceFromUrl(url: string): FileReference | null {
	const href = url.trim();
	if (href === "" || href.startsWith("#")) return null;
	const sandboxed = SANDBOX_ROOT.test(href);
	const rest = href.replace(SANDBOX_ROOT, "").replace(FILE_URL_ROOT, "");
	const location = rest.match(LINE_ANCHOR) ?? rest.match(LINE_SUFFIX);
	const target = location ? rest.slice(0, location.index) : rest;
	if (SCHEME.test(target)) return null;
	const path = decoded(target.replace(/[?#].*$/, ""));
	if (path === "" || (sandboxed && !chatWorkspacePath(path))) return null;
	return location ? { path, line: Number(location[1]) } : { path };
}

/**
 * `example.com/x` as a web address and any other link as written. A file of
 * that name wins, as on desktop; a host that cannot say leaves the address.
 */
export async function withWebAddress(
	url: string,
	hasFile: ((path: string) => Promise<boolean>) | null,
): Promise<string> {
	const webUrl = bareWebUrl(url);
	const file = webUrl && fileReferenceFromUrl(url);
	if (!file) return webUrl ?? url;
	const isFile = (await hasFile?.(file.path).catch(() => false)) ?? false;
	return isFile ? url : webUrl;
}

/** Loads as written: the phone needs nothing from the workspace. */
export function isRemoteUrl(url: string): boolean {
	return /^(?:https?|data):/i.test(url);
}

/** What `filesystem.readChatImage` takes for an image in the worktree, or null when it would refuse it. */
export function workspaceImageSource(
	url: string,
	worktreePath: string | null,
): string | null {
	let source = url.replace(SANDBOX_ROOT, "").replace(FILE_URL_ROOT, "");
	if (worktreePath) {
		const root = `${worktreePath.replace(/\/$/, "")}/`;
		const encodedRoot = root.split("/").map(encodeURIComponent).join("/");
		for (const prefix of [root, encodedRoot]) {
			if (source.startsWith(prefix)) {
				source = source.slice(prefix.length);
				break;
			}
		}
	}
	return chatImagePath(source) ? source : null;
}
