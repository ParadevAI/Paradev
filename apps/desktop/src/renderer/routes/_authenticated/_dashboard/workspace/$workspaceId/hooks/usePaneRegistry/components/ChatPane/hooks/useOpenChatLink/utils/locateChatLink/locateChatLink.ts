import { bareWebUrl } from "@superset/shared/bare-web-url";
import {
	type LocatedPath,
	locatePath,
	type PathHost,
} from "@superset/shared/file-links";

export type ChatLinkTarget =
	| ({ kind: "path" } & LocatedPath)
	| { kind: "web"; url: string };

export async function locateChatLink(
	href: string,
	path: string,
	host: PathHost,
): Promise<ChatLinkTarget | null> {
	const located = await locatePath(path, host);
	if (located) return { kind: "path", ...located };
	const url = bareWebUrl(href);
	return url ? { kind: "web", url } : null;
}
