export function segmentFills(usedPercent: number, segments: number): number[] {
	const filled = (usedPercent / 100) * segments;
	return Array.from({ length: segments }, (_, index) =>
		Math.min(Math.max(filled - index, 0), 1),
	);
}
