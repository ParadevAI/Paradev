export type FileViewStatus = "ready" | "failed" | "unreachable" | "loading";

/** What the viewer shows. A host that has not answered yet is loading, not unreachable. */
export function fileViewStatus({
	hasFile,
	isError,
	hasHost,
	isResolving,
	sandboxUnreachable,
}: {
	hasFile: boolean;
	isError: boolean;
	hasHost: boolean;
	isResolving: boolean;
	sandboxUnreachable: boolean;
}): FileViewStatus {
	if (hasFile) return "ready";
	if (isError) return "failed";
	if (!hasHost && (sandboxUnreachable || !isResolving)) return "unreachable";
	return "loading";
}
