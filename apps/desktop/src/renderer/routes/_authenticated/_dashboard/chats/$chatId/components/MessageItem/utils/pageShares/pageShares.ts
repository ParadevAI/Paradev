import { pageSlugFromLink } from "../../components/MessageLink/utils/pageLink";

export interface PageShare {
	slug: string;
	href: string;
	/** The words the link was written with; null for a bare address. */
	label: string | null;
}

const CODE = /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g;
const LINK =
	/\[((?:\\.|[^\]\\])*)\]\(\s*<?(https?:\/\/[^\s)>]+)>?\s*\)|<?(https?:\/\/[^\s<>"'`]+)>?/g;
const TRAILING = /[.,;:!?'")\]*}]+$/;

function* pageLinks(text: string) {
	for (const match of text.replace(CODE, " ").matchAll(LINK)) {
		const [whole, label, linked, bare] = match;
		const href = linked ?? bare?.replace(TRAILING, "") ?? "";
		const slug = pageSlugFromLink(href);
		if (slug) yield { whole, slug, href, label: label ?? null };
	}
}

/** The pages a message links to, each once, in the order it names them. */
export function pageShares(text: string): PageShare[] {
	const shares = new Map<string, PageShare>();
	for (const { slug, href, label } of pageLinks(text)) {
		if (!shares.has(slug)) shares.set(slug, { slug, href, label });
	}
	return [...shares.values()];
}

/** The message says nothing besides the pages it links. */
export function onlyPageLinks(text: string): boolean {
	let rest = text;
	let found = false;
	for (const { whole } of pageLinks(text)) {
		found = true;
		rest = rest.replace(whole, "");
	}
	return found && rest.trim().replace(/[.,;:!?]/g, "") === "";
}
