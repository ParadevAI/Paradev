/** The newest chat that replaced this one, or null when none did. */
export function replacementOf(
	storedChatOf: Readonly<Record<string, string>>,
	sessionId: string,
): string | null {
	const root = storedChatOf[sessionId] ?? sessionId;
	const replacements = Object.keys(storedChatOf).filter(
		(id) => storedChatOf[id] === root,
	);
	const newest = replacements.at(-1);
	return newest && newest !== sessionId ? newest : null;
}
