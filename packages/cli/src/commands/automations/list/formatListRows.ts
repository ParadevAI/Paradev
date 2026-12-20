import { table } from "@superset/cli-framework";
import { formatAutomationDate } from "@superset/tools/operations/automations/format";

type ListedTrigger = { kind: string; config?: { event?: unknown } | null };

const PROMPT_WIDTH = 48;

export function splitIncludes(values: string[] | undefined): string[] {
	return (values ?? [])
		.flatMap((value) => value.split(","))
		.map((value) => value.trim())
		.filter(Boolean);
}

export function summarizeTriggers(triggers: ListedTrigger[]): string {
	if (triggers.length === 0) return "—";
	return triggers
		.map((trigger) => {
			const event = trigger.config?.event;
			return typeof event === "string"
				? `${trigger.kind}:${event}`
				: trigger.kind;
		})
		.join(", ");
}

export function truncatePrompt(prompt: string): string {
	const line = prompt.replace(/\s+/g, " ").trim();
	if (line.length === 0) return "—";
	return line.length > PROMPT_WIDTH
		? `${line.slice(0, PROMPT_WIDTH - 1)}…`
		: line;
}

export function formatListRows(rows: Record<string, unknown>[]): string {
	const withPrompt = rows.some((row) => typeof row.prompt === "string");
	const withTriggers = rows.some((row) => Array.isArray(row.triggers));

	const columns = [
		"id",
		"name",
		"group",
		"agent",
		"schedule",
		"enabled",
		"nextRun",
	];
	const headers = [
		"ID",
		"NAME",
		"GROUP",
		"AGENT",
		"SCHEDULE",
		"ENABLED",
		"NEXT RUN",
	];
	if (withTriggers) {
		columns.push("triggers");
		headers.push("TRIGGERS");
	}
	if (withPrompt) {
		columns.push("prompt");
		headers.push("PROMPT");
	}

	return table(
		rows.map((row) => ({
			id: row.id,
			name: row.name,
			group: row.group ?? "—",
			agent: row.agent,
			schedule:
				row.scheduleText ??
				row.rrule ??
				((row.triggerCount as number) > 0 ? "event triggered" : "no triggers"),
			enabled: row.enabled ? "yes" : "no",
			nextRun: formatAutomationDate(
				row.nextRunAt as Date | string | null | undefined,
				row.timezone as string | null | undefined,
			),
			triggers: Array.isArray(row.triggers)
				? summarizeTriggers(row.triggers as ListedTrigger[])
				: undefined,
			prompt:
				typeof row.prompt === "string" ? truncatePrompt(row.prompt) : undefined,
		})),
		columns,
		headers,
	);
}
