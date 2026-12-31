import { bareWebUrl } from "@superset/shared/bare-web-url";
import { appLinkFromUrl } from "@/lib/app-links";
import { fileReferenceFromUrl } from "@/lib/file-links";

/** What a held link is: the web address it can be opened and shared at, or a file path. */
export function linkMenuTarget(
	url: string,
	webUrl: string,
): { browserUrl: string | null; isFile: boolean } {
	const browserUrl =
		appLinkFromUrl(url, webUrl)?.webUrl ??
		(/^https?:/i.test(url) ? url : bareWebUrl(url));
	return {
		browserUrl,
		isFile: browserUrl === null && fileReferenceFromUrl(url) !== null,
	};
}
