/** A create whose answer was lost but whose row shows up: its launch comes back, and the composer keeps only the follow-ups. */
export function landedAfterAll<Launch extends { prompt: string }>(failure: {
	text: string;
	launch: Launch;
}): { launch: Launch; draft: string } {
	return {
		launch: failure.launch,
		draft: failure.text.slice(failure.launch.prompt.length).trim(),
	};
}
