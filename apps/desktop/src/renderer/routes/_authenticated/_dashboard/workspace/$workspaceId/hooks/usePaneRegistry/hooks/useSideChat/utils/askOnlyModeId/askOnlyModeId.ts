const ASK_ONLY_MODE_IDS = ["plan", "read-only", "default"];

/** The strictest mode the agent offers that changes no file without the user's approval. */
export function askOnlyModeId(
	modes: readonly { id: string }[] | undefined,
): string | undefined {
	return ASK_ONLY_MODE_IDS.find((id) => modes?.some((mode) => mode.id === id));
}
