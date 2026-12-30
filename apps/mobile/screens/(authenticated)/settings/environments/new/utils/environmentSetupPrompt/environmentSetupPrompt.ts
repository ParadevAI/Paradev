/** The desktop app sends the same text; keep the two alike. */
export function environmentSetupAgentPrompt(environmentUrl: string): string {
	return [
		"Set up a new development environment for this codebase. Run the relevant applications and demonstrate that the environment works end to end.",
		[
			`Use the paradev:environment skill to set up the cloud environment ${environmentUrl}.`,
			"You are already in a box on that environment, so set it up here instead of starting another box.",
			"Before you load the skill, tell me in two or three sentences that you do this in the background so that new cloud workspaces start with the dependencies installed and the dev server running, that it can take half an hour or more, and that I can work in another workspace until Paradev notifies me that you have a question or that you have finished.",
		].join(" "),
	].join("\n\n");
}
