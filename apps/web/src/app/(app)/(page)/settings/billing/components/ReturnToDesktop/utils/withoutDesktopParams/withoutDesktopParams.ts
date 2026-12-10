export function withoutDesktopParams(location: {
	pathname: string;
	search: string;
}): string {
	const search = new URLSearchParams(location.search);
	for (const key of [...search.keys()]) {
		if (key.startsWith("desktop_")) search.delete(key);
	}
	const query = search.toString();
	return query ? `${location.pathname}?${query}` : location.pathname;
}
