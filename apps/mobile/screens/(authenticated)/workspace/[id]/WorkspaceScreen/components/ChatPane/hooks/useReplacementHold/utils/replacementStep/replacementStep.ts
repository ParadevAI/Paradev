/** Desktop's rule for when a resumed chat may take the finished one's place. */
export function replacementStep(
	state: { live: boolean; session: { status: string } | null } | undefined,
): "wait" | "ready" | "dead" {
	const status = state?.session?.status;
	if (status === "dead") return "dead";
	if (state?.live && status !== "starting") return "ready";
	return "wait";
}
