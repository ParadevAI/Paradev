/** The rule superset-boot's `same_repository` applies: case, a trailing slash and `.git` do not count. */
export function sameRepository(a: string, b: string): boolean {
	const normal = (url: string) =>
		url
			.trim()
			.toLowerCase()
			.replace(/\/$/, "")
			.replace(/\.git$/, "");
	return normal(a) !== "" && normal(a) === normal(b);
}
