import type { TriggerEvent } from "../../../triggerContext";

export const EVENT_TITLE_MAX = 200;

type TitledEvent = Pick<
	TriggerEvent,
	"provider" | "eventType" | "title" | "payload"
>;

interface GithubSubjects {
	pull_request?: { number?: number };
	issue?: { number?: number };
}

const cut = (text: string) =>
	text.length > EVENT_TITLE_MAX
		? `${text.slice(0, EVENT_TITLE_MAX - 1)}…`
		: text;

function githubTitle(event: TitledEvent): string | null {
	const payload = (event.payload ?? {}) as GithubSubjects;
	const [kind, action = ""] = event.eventType.split(".");
	const said = action.replaceAll("_", " ");
	const pr = payload.pull_request?.number;
	const issue = payload.issue?.number;
	if (kind === "pull_request" && pr) return `PR #${pr} ${said}: ${event.title}`;
	if (kind?.startsWith("pull_request_review") && pr)
		return `Review on PR #${pr}: ${event.title}`;
	if (kind === "issue_comment" && issue)
		return `Comment on #${issue}: ${event.title}`;
	if (kind === "issues" && issue)
		return `Issue #${issue} ${said}: ${event.title}`;
	return null;
}

/** What people see as an event's title in the Dev's chat; a schedule run is the automation's name. */
export function eventTitle(event: TitledEvent | null, automationName: string) {
	if (!event) return cut(automationName);
	const title =
		(event.provider === "github" ? githubTitle(event) : null) ?? event.title;
	return cut(title.trim() || automationName);
}
