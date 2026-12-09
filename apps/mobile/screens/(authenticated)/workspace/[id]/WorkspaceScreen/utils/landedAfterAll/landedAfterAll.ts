export function landedAfterAll<Launch extends { prompt: string }>(
	failure: { text: string; launch: Launch },
	typed: string,
): { launch: Launch; draft: string | null } {
	const { text, launch } = failure;
	const rest = text.startsWith(launch.prompt)
		? text.slice(launch.prompt.length).trim()
		: text;
	return { launch, draft: typed.trim() === text.trim() ? rest : null };
}
