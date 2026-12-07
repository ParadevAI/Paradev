import { PARADEV_CLI_FALLBACK } from "renderer/routes/_authenticated/_dashboard/utils/paradevCliFallback";

// Agent instructions, not interface copy. Claude plugins use paradev:page;
// managed skill directories expose the same skill as paradev-page.
const INTRO =
	"Help me create and publish a Paradev Page using the Paradev Pages skill.";

const LOAD_SKILL =
	"First load and follow the Pages skill: paradev:page in the Paradev plugin, or paradev-page in your available skills. Read its SKILL.md before creating content. If neither name is available, look for the installed Paradev Pages skill; if it is missing, explain that setup is needed instead of substituting a generic HTML workflow or a Claude artifact.";

const ASK_WHAT_TO_CREATE =
	"Explain briefly that you will publish a page my teammates can open and comment on, then ask what I want to create and who it is for. Examples include a design doc, report, or proposal. Gather any source material needed.";

const BUILD_AND_PUBLISH = `Before building, run paradev pages --help and paradev auth whoami to check that the CLI supports Pages and is authenticated. Follow the skill's content policy and design guidance. Keep the source inside this workspace and verify it renders correctly.

Publish with paradev pages publish, following the skill's instructions. Creating an HTML file or opening a local preview does not complete this task. Only report it as published after the command succeeds and returns a page URL. Verify that the publish result reports watching: true for this agent session; if not, explain that comment delivery is not active and what needs fixing.

Return the published link and explain how teammates can pin comments to the page. When feedback arrives, update the source, republish to the same page, reply with what changed, and resolve only the threads you addressed. If authentication, upload, or watching fails, report the failing command and actual error clearly; do not claim the page or feedback loop is ready.`;

export function buildPageAgentPrompt(request?: string): string {
	const trimmed = request?.trim();
	const brief = trimmed
		? `This is what the page should cover:\n\n${trimmed}\n\nUse this workspace as the source material. Ask me only if something essential is missing.`
		: ASK_WHAT_TO_CREATE;
	return [
		INTRO,
		LOAD_SKILL,
		brief,
		PARADEV_CLI_FALLBACK,
		BUILD_AND_PUBLISH,
	].join("\n\n");
}
