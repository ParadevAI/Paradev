const FALLBACK = "17k+";

export function formatStarFloor(stars: number | null): string {
	if (!stars || stars < 1000) return FALLBACK;
	return `${Math.floor(stars / 1000)}k+`;
}
