import { chatImagePath, chatWorkspacePath } from "@superset/chat/core";
import { bareWebUrl } from "@superset/shared/bare-web-url";
import {
	type LocatedPath,
	parseFileHref,
	sandboxRelativePath,
	workspaceMediaSource,
} from "@superset/shared/file-links";

export interface FileReference {
	path: string;
	line?: number;
}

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

/** The file a link in an agent's reply names, or null when it names something else. */
export function fileReferenceFromUrl(url: string): FileReference | null {
	const href = url.trim();
	const sandboxed = sandboxRelativePath(href);
	const file = parseFileHref(sandboxed ?? href);
	if (!file || (sandboxed !== null && !chatWorkspacePath(file.path)))
		return null;
	return file.row ? { path: file.path, line: file.row } : { path: file.path };
}

const HOST_ANSWER_MS = 3_000;

function endsWithPath(resolvedPath: string, path: string): boolean {
	return `/${resolvedPath.replace(/\\/g, "/")}`.endsWith(`/${path}`);
}

/**
 * `example.com/x` as a web address and any other link as written. A file of
 * that whole name wins, as on desktop; a host that fails or is slow leaves the
 * address.
 */
export async function withWebAddress(
	url: string,
	locateFile: ((path: string) => Promise<LocatedPath | null>) | null,
	hostAnswerMs = HOST_ANSWER_MS,
): Promise<string> {
	const webUrl = bareWebUrl(url);
	const file = webUrl && fileReferenceFromUrl(url);
	if (!file) return webUrl ?? url;
	if (!locateFile) return webUrl;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const located = await Promise.race([
		locateFile(file.path).catch(() => null),
		new Promise<null>((resolve) => {
			timer = setTimeout(() => resolve(null), hostAnswerMs);
		}),
	]);
	clearTimeout(timer);
	return located && endsWithPath(located.resolvedPath, file.path)
		? url
		: webUrl;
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
	const source = workspaceMediaSource(
		sandboxRelativePath(url) ?? url,
		worktreePath ?? undefined,
	);
	return chatImagePath(source) ? source : null;
}
