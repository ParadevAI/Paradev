export function fellAsleep(
	previous: string | null,
	current: string | null,
): boolean {
	return previous !== null && previous !== "asleep" && current === "asleep";
}
