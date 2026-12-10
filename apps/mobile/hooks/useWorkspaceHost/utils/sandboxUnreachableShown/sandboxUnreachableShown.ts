export function sandboxUnreachableShown(
	hostKnown: boolean,
	accessFailed: boolean,
	wakeFailed: boolean,
): boolean {
	return wakeFailed || (!hostKnown && accessFailed);
}
