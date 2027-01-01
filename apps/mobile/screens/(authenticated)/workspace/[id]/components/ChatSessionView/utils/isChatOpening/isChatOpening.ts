/** The chat has nothing to draw yet and nothing else on screen says why. */
export function isChatOpening(input: {
	status: "loading" | "ready";
	hasRows: boolean;
	/** Made a moment ago, so it is known to be empty. */
	fresh: boolean;
	launchWaiting: boolean;
	explained: boolean;
}): boolean {
	return (
		input.status === "loading" &&
		!input.hasRows &&
		!input.fresh &&
		!input.launchWaiting &&
		!input.explained
	);
}
