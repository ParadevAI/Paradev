import {
	type OwnTrigger,
	TASK_UPDATES,
	TASK_UPDATES_TITLE,
	type TriggerApps,
	type TriggerEvent,
	type TriggerEventDetail,
	type TriggerEvents,
	type TriggerList,
	type TriggerOutcome,
} from "./types.ts";

const INSTRUCTIONS_SHOWN = 200;

const OUTCOMES: Record<TriggerOutcome, string> = {
	working: "you are working on it",
	told: "told the chat",
	did: "did something",
	skipped: "nothing needed",
	failed: "failed",
};

const shortId = (id: string) => id.slice(0, 8);
const when = (at: string) => `${at.slice(0, 16).replace("T", " ")} UTC`;
const more = (nextOffset: number | null) =>
	nextOffset === null ? [] : [`More: offset ${nextOffset}`];

const oneLine = (text: string, max: number) => {
	const line = text.replace(/\s+/g, " ").trim();
	return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

export function appsText({ apps, notConnected }: TriggerApps): string {
	const starred = (config: string[], needs: string[]) =>
		config.map((key) => (needs.includes(key) ? `${key}*` : key)).join(", ");
	return [
		...apps.flatMap(({ app, name, accounts, events }) => [
			`${app}${accounts ? ` (${name}: ${accounts.map(({ label, id }) => `${label}, ${shortId(id)}`).join("; ")})` : ""}`,
			...events.map(
				({ events: slugs, config, needs }) =>
					`  ${slugs.length ? `${slugs.join(", ")}: ` : ""}${starred(config, needs)}`,
			),
		]),
		"",
		"* is needed. Give names, not ids (channels=#support); several with commas. People also take me, and any means everyone.",
		...(notConnected.length
			? [
					`Not connected: ${notConnected.join(", ")}. A person connects them on the chat's Plugins page.`,
				]
			: []),
	].join("\n");
}

export function triggerText(trigger: OwnTrigger): string {
	const states = [
		`${trigger.source}${trigger.more ? ` +${trigger.more} more` : ""}`,
		trigger.paused ? "paused" : `${trigger.today} today`,
		...(trigger.madeBy === "you" ? [] : [`made by ${trigger.madeBy}`]),
		...(trigger.here ? [] : ["in another chat"]),
	];
	const config = Object.entries(trigger.config).map(
		([key, value]) => `${key}=${value}`,
	);
	return [
		`${shortId(trigger.id)}  ${trigger.title} (${states.join(", ")})`,
		`  ${[...(trigger.event ? [trigger.event] : []), ...config].join("; ")}`,
		`  ${oneLine(trigger.instructions, INSTRUCTIONS_SHOWN)}`,
	].join("\n");
}

export function triggersText(list: TriggerList): string {
	return [
		...list.triggers.map(triggerText),
		...(list.total === 0 ? ["You have no triggers of your own here."] : []),
		`${TASK_UPDATES}  ${TASK_UPDATES_TITLE} (comments on your tasks, built in, ${list.taskUpdatesToday} today)`,
		...more(list.nextOffset),
	].join("\n");
}

const outcomeText = ({ outcome, note }: TriggerEvent) =>
	`${OUTCOMES[outcome]}${note ? `: ${oneLine(note, INSTRUCTIONS_SHOWN)}` : ""}`;

export function eventsText({ events, nextOffset }: TriggerEvents): string {
	if (events.length === 0) return "Nothing came in.";
	return [
		...events.map((event) =>
			[
				`${shortId(event.id)}  ${when(event.at)}  ${event.trigger}: ${oneLine(event.title, INSTRUCTIONS_SHOWN)}`,
				`  ${event.from ? `from ${event.from}, ` : ""}${outcomeText(event)}`,
			].join("\n"),
		),
		...more(nextOffset),
	].join("\n");
}

export function eventText(event: TriggerEventDetail): string {
	const { run } = event;
	return [
		`${event.id}  ${event.title}`,
		`Trigger: ${event.trigger} (${shortId(event.triggerId)})`,
		`Time: ${when(event.at)}`,
		...(event.from ? [`From: ${event.from}`] : []),
		`What you did: ${outcomeText(event)}`,
		`Run: ${run.status}${run.startedAt ? `, started ${when(run.startedAt)}` : ""}${run.endedAt ? `, ended ${when(run.endedAt)}` : ""}`,
		...(event.link ? [`Link: ${event.link}`] : []),
		...(event.messageId ? [`Message: #${shortId(event.messageId)}`] : []),
		...(event.content ? ["", "What came in:", event.content] : []),
	].join("\n");
}
