import { hostname } from "node:os";
import { isAbsolute } from "node:path";

export const OSC7_ID = 7;

const MAX_OSC7_LENGTH = 4096;

function localHostnames(): Set<string> {
	const name = hostname().toLowerCase();
	return new Set(["", "localhost", name, name.split(".")[0] ?? name]);
}

/** Directory from an OSC 7 payload (`file://host/path`), or null if it is not a local absolute path. */
export function parseOsc7Cwd(
	data: string,
	localHosts: Set<string> = localHostnames(),
): string | null {
	if (data.length > MAX_OSC7_LENGTH) return null;
	let url: URL;
	try {
		url = new URL(data);
	} catch {
		return null;
	}
	if (url.protocol !== "file:") return null;
	if (!localHosts.has(url.hostname.toLowerCase())) return null;
	let path: string;
	try {
		path = decodeURIComponent(url.pathname);
	} catch {
		return null;
	}
	if (!isAbsolute(path) || path.includes("\0")) return null;
	return path;
}
