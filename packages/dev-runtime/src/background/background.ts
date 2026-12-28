export type TaskKind = "agent" | "shell" | "monitor";
export type TaskStatus =
	| "running"
	| "completed"
	| "failed"
	| "stopped"
	| "lost";

/** One piece of background work, as the Dev's chat keeps it: who it belongs to and how it stands. */
export interface TaskRecord {
	id: string;
	/** What the Dev called it (an agent's `name`), to reach it by. */
	name?: string;
	kind: TaskKind;
	/** The session that started it: its notice goes to that session's chat. */
	sessionId: string;
	/** Its few words: "compare flights to Goa". */
	description: string;
	/** An agent's type (researcher, writer…). */
	agentType?: string;
	/** False while an agent works in the turn that started it; its end then comes back to that turn, not as a notice. */
	background: boolean;
	status: TaskStatus;
	startedAt: string;
	endedAt?: string;
}

/** How background work ended (or, for a monitor, what it saw), for its notice. */
export interface TaskEnd {
	status: Exclude<TaskStatus, "running"> | "event";
	/** One line: `Agent "compare flights" finished`. */
	summary: string;
	result?: string;
	usage?: string;
	/** Where its full output is (a command's log), for the Dev to read when it needs more. */
	outputFile?: string;
}

const esc = (text: string) =>
	text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/**
 * The notice the Dev reads when background work ends, in Claude Code's shape: an envelope it can't mistake for
 * someone in the chat, then the task's id, kind and status, a one-line summary, and its result.
 */
export function noticeText(
	task: { id: string; kind: TaskKind },
	end: TaskEnd,
): string {
	const tag = (name: string, value: string | undefined) =>
		value ? `<${name}>${esc(value)}</${name}>` : null;
	const what =
		end.status === "event"
			? "a monitor you started saw something"
			: "work you started ended";
	return [
		`[Background notice: ${what}. This is the system, not a message from anyone in the chat.]`,
		"<task-notification>",
		tag("task-id", task.id),
		tag("task-type", task.kind),
		tag("status", end.status),
		tag("summary", end.summary),
		tag("output-file", end.outputFile),
		tag("result", end.result),
		tag("usage", end.usage),
		"</task-notification>",
	]
		.filter(Boolean)
		.join("\n");
}

export const seconds = (ms: number) =>
	ms < 90_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`;

export const lastLines = (text: string, n: number) =>
	text.trimEnd().split("\n").slice(-n).join("\n");

/** What a command's end says, from how its process ended. */
export function commandEnd(input: {
	description: string;
	exitCode: number | null;
	how: "exited" | "expired" | "lost";
	lifeMs: number;
	outputFile: string;
	output: string;
}): TaskEnd {
	const what = `Command "${input.description}"`;
	const summary =
		input.how === "expired"
			? `${what} was stopped after its ${seconds(input.lifeMs)} limit`
			: input.how === "lost"
				? `${what} didn't finish: the box it ran in stopped`
				: `${what} exited with code ${input.exitCode}`;
	return {
		status:
			input.how === "lost"
				? "lost"
				: input.how === "exited" && input.exitCode === 0
					? "completed"
					: "failed",
		summary,
		outputFile: input.outputFile,
		result: lastLines(input.output, 40) || "(no output)",
	};
}

/** What a monitor's end says. */
export function monitorEnd(input: {
	description: string;
	exitCode: number | null;
	how: "exited" | "expired" | "flooded" | "lost";
	lifeMs: number;
	perHour: number;
	outputFile: string;
	output: string;
}): TaskEnd {
	const what = `Monitor "${input.description}"`;
	const code = input.exitCode;
	const failed =
		input.how === "flooded" ||
		(input.how === "exited" && code !== null && code !== 0 && code < 128);
	const summary =
		input.how === "flooded"
			? `${what} was stopped: more than ${input.perHour} notices in an hour. Narrow what it prints before starting it again`
			: input.how === "lost"
				? `${what} didn't finish: the box it ran in stopped`
				: failed
					? `${what}'s command exited with code ${code}`
					: input.how === "exited"
						? `${what} ended: its command finished`
						: `${what} ended after ${seconds(input.lifeMs)}; start it again if you still need it`;
	return {
		status: input.how === "lost" ? "lost" : failed ? "failed" : "completed",
		summary,
		outputFile: input.outputFile,
		...(lastLines(input.output, 10)
			? { result: lastLines(input.output, 10) }
			: {}),
	};
}

const EVENT_LINES = 40;
const EVENT_CHARS = 8_000;

/**
 * A monitor's new lines, as the notice of an event that doesn't end it: only the last ones, the rest in its output file.
 * `lineCap` is how many lines its box sends at most in one event; an event that reached it may have left lines out.
 */
export function monitorEvent(
	description: string,
	lines: string[],
	outputFile?: string,
	lineCap?: number,
): TaskEnd {
	const kept = lines.slice(-EVENT_LINES).join("\n").slice(-EVENT_CHARS);
	const cut = kept.length < lines.join("\n").length;
	const capped = lineCap !== undefined && lines.length >= lineCap;
	const count = `${capped ? "at least " : ""}${lines.length} new line${lines.length === 1 ? "" : "s"}`;
	const note = capped
		? `(The first ${lines.length} lines of this window; any after them are only in its output file.)\n`
		: cut
			? "(Only the end of what it printed; the rest is in its output file.)\n"
			: "";
	return {
		status: "event",
		summary: `Monitor "${description}" saw ${count}`,
		...(outputFile ? { outputFile } : {}),
		result: `${note}${kept}`,
	};
}

/**
 * The Dev's chat's background work: commands, monitors and agents. Each is recorded with the session that started
 * it; its end, and each of a monitor's events, reaches that session's chat as a notice turn with `noticeText`. Work
 * the Dev stops itself sends no notice.
 */
export interface BackgroundHost {
	/**
	 * Records a command or monitor that runs in the box now, so its end (and a monitor's lines) come as notices. With
	 * `limit`, only while fewer of its kind run for the Dev: the count and the record are one step, so calls at the same
	 * time cannot pass the limit together. False when refused; true when recorded now or before.
	 */
	start(record: {
		id: string;
		kind: "shell" | "monitor";
		description: string;
		/** A monitor's line pattern. */
		pattern?: string;
		/** How long it may run. */
		lifeMs: number;
		/** How many of its kind may run for the Dev at once, across its chats. */
		limit?: number;
	}): Promise<boolean>;
	/** Stops running work in this chat by id, with no notice; undefined when it isn't running. */
	stop(id: string): Promise<{ said?: string } | undefined>;
	/** This chat's work by id, or an agent's name. */
	get(ref: string): Promise<TaskRecord | undefined>;
	/** This chat's work, newest first. */
	inChat(): Promise<TaskRecord[]>;
	/** How many of a kind run for this Dev, across its chats. */
	running(kind: TaskKind): Promise<number>;
}

/** Where the box keeps a process's output: its job log, which `read` opens. */
export const jobLogPath = (jobsDir: string, sessionId: string, jobId: string) =>
	`${jobsDir.replace(/\/+$/, "")}/${sessionId}/${jobId}.log`;
