export type FrameNavigation = "load" | "open" | "block";

const SUBFRAME_ONLY_PROTOCOLS = new Set(["blob:", "data:"]);

export function frameNavigation(
	request: { url: string; isTopFrame: boolean; navigationType?: string },
	src: string,
): FrameNavigation {
	let target: URL;
	try {
		target = new URL(request.url);
	} catch {
		return "block";
	}
	if (target.protocol === "about:") return "load";
	if (target.protocol !== "http:" && target.protocol !== "https:") {
		return !request.isTopFrame && SUBFRAME_ONLY_PROTOCOLS.has(target.protocol)
			? "load"
			: "block";
	}
	if (!request.isTopFrame) return "load";
	if (target.origin === originOf(src)) return "load";
	return request.navigationType === "click" ? "open" : "load";
}

export function originOf(url: string): string | null {
	try {
		return new URL(url).origin;
	} catch {
		return null;
	}
}
