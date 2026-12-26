export interface Breadcrumb {
	name: string;
	url: string;
}

/**
 * Docs home, then each parent path that is itself a page, then the page.
 * Parent folders without their own page (such as /sdk) are skipped.
 */
export function buildBreadcrumbs({
	baseUrl,
	homeName,
	pageUrl,
	titleOf,
}: {
	baseUrl: string;
	homeName: string;
	pageUrl: string;
	titleOf: (url: string) => string | undefined;
}): Breadcrumb[] {
	const crumbs: Breadcrumb[] = [{ name: homeName, url: `${baseUrl}/` }];
	if (pageUrl === "/") return crumbs;

	const segments = pageUrl.split("/").filter(Boolean);
	for (let depth = 1; depth <= segments.length; depth++) {
		const url = `/${segments.slice(0, depth).join("/")}`;
		const name = titleOf(url);
		if (name) crumbs.push({ name, url: `${baseUrl}${url}` });
	}
	return crumbs;
}
