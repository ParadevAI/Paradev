export function getTerminalName({
	runtimeTitle,
	customTitle,
}: {
	runtimeTitle?: string | null;
	customTitle?: string | null;
}): string | undefined {
	return runtimeTitle?.trim() || customTitle?.trim() || undefined;
}
