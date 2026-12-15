export const ENVIRONMENT_SETUP_PROMPT =
	"Please set up the development environment for this codebase. Run the application(s) and demonstrate that the environment is working.";

const BACKGROUND_NOTE_REQUEST =
	"Before you load the skill, tell me in two or three sentences that you do this in the background so that new cloud workspaces start with the dependencies installed and the dev server running, that it can take half an hour or more, and that I can work in another workspace until Paradev notifies me that you have a question or that the environment is ready.";

export function withEnvironmentSetupSkill(
	prompt: string,
	environmentUrl: string,
): string {
	const setUp = [
		`Use the paradev:environment skill to set up the cloud environment ${environmentUrl}.`,
		"You are already in a box on that environment, so set it up here instead of starting another box.",
		BACKGROUND_NOTE_REQUEST,
	].join(" ");
	return [prompt.trim(), setUp].filter(Boolean).join("\n\n");
}

export function environmentSetupAgentPrompt(environmentUrl: string): string {
	return withEnvironmentSetupSkill(
		"Set up a new development environment for this codebase. Run the relevant applications and demonstrate that the environment works end to end.",
		environmentUrl,
	);
}
