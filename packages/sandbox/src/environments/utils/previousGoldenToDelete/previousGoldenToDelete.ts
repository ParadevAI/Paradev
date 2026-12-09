export function previousGoldenToDelete(
	previous: { sourceKind: string; sourceRef: string } | undefined,
	golden: string,
	buildGoldenRefs: ReadonlySet<string | null>,
): string | null {
	if (previous?.sourceKind !== "fork" || previous.sourceRef === golden)
		return null;
	return buildGoldenRefs.has(previous.sourceRef) ? null : previous.sourceRef;
}
