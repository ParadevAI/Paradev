/** A deep link passes search values as raw strings, so `"true"` counts too. */
export function isTrueSearchParam(value: unknown): boolean {
	return value === true || value === "true";
}
