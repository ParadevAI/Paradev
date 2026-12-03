export function isPersistedCloudWorkspaceList(
	queryKey: readonly unknown[],
): boolean {
	const input = (queryKey[1] as { input?: { archived?: unknown } } | undefined)
		?.input;
	return input?.archived !== true;
}
