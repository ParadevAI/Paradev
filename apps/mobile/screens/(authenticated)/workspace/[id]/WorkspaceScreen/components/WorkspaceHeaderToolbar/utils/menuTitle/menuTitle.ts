// iOS menus wrap long titles and have no truncation option.
const MAX_CHARS = 14;
const SHELL_PROMPT_TITLE = /^[^@\s]+@[^:\s]+:(\S+)$/;

function shortTitle(title: string): string {
	const path = title.match(SHELL_PROMPT_TITLE)?.[1];
	if (!path) return title;
	return path.split("/").filter(Boolean).at(-1) ?? path;
}

export function menuTitle(title: string): string {
	const chars = Array.from(shortTitle(title.replace(/\s+/g, " ").trim()));
	if (chars.length <= MAX_CHARS) return chars.join("");
	const kept = chars.slice(0, MAX_CHARS - 1).join("");
	return `${kept.trimEnd()}…`;
}
