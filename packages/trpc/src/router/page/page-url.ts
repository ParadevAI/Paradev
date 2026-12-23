import { env } from "../../env";

const LEGACY_WEB_URL = "https://app.superset.sh";
const WEB_URL = "https://app.paradev.com";

export function pageUrlOn(webUrl: string, slug: string): string {
	const base = webUrl.replace(/\/$/, "");
	return `${base === LEGACY_WEB_URL ? WEB_URL : base}/page/${slug}`;
}

export function pageUrl(slug: string): string {
	return pageUrlOn(env.NEXT_PUBLIC_WEB_URL, slug);
}
