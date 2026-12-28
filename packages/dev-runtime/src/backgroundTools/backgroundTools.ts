import {
	DEFAULT_MAX_BYTES,
	DEFAULT_MAX_LINES,
	HostCallError,
	type HostClient,
	type InterruptedCall,
	type ToolDefinition,
	truncateTail,
} from "@superset_sh/harness/embed";
import { Type } from "typebox";
import {
	type BackgroundHost,
	lastLines,
	seconds,
} from "../background/index.ts";
import { jobIdFor } from "../boxClient/index.ts";

export interface BackgroundToolsOptions {
	/** The Dev's box. */
	box: HostClient;
	/** The box's session for the step's processes. */
	sessionId: string;
	background: BackgroundHost;
	/** Whether the turn may move work to the background: a chat's own turn, not another Dev's question. */
	canBackground: boolean;
	/** Where the box keeps a process's output. */
	outputFile: (jobId: string) => string;
	limits?: Partial<CommandLimits>;
	/** How long the step has left: a command kept in the turn waits no longer, so the step ends in time. */
	stepLeftMs?: () => number;
}

interface KeptCommand {
	description: string;
	timeoutMs: number;
	signal: AbortSignal | undefined;
}

export interface CommandLimits {
	/** A command kept in the turn: its timeout by default and at most (Claude Code: 2 min, 10 min). */
	foregroundMs: number;
	foregroundMaxMs: number;
	/** A command in the background: its life by default and at most (Claude Code: 30 min, 2 h). */
	backgroundMs: number;
	backgroundMaxMs: number;
	/** A monitor: its life by default and at most. */
	monitorMs: number;
	monitorMaxMs: number;
	/** Notices one monitor may send an hour before it's stopped: each can be a turn. */
	monitorPerHour: number;
	/** Commands and monitors running in the background at once for a Dev, across its chats; one more is refused. */
	backgroundCommands: number;
	monitors: number;
	/** The shortest timeout a call may ask for. */
	minMs: number;
}

export const DEFAULT_COMMAND_LIMITS: CommandLimits = {
	foregroundMs: 120_000,
	foregroundMaxMs: 600_000,
	backgroundMs: 30 * 60_000,
	backgroundMaxMs: 2 * 60 * 60_000,
	monitorMs: 5 * 60_000,
	monitorMaxMs: 60 * 60_000,
	monitorPerHour: 30,
	backgroundCommands: 10,
	monitors: 5,
	minMs: 1_000,
};

/** Each non-empty line a monitor's command prints is an event. */
export const MONITOR_LINE_PATTERN = "\\S";

/** The longest one read of a process waits: the box client's limit. */
const READ_WAIT_MS = 20_000;

const NO_BACKGROUND =
	"Background commands need a chat's own turn (not another Dev's question). Run it here with a timeout (at most 10 min), or leave it for a turn in the chat.";

const bashParams = (may: boolean) =>
	Type.Object({
		command: Type.String({ description: "The bash command to run" }),
		timeout: Type.Optional(
			Type.Number({
				description: may
					? "In milliseconds. Kept in the turn: how long it may take before it moves to the background (default 2 min, at most 10). In the background: how long it may run (default 30 min, at most 2 h)"
					: "In milliseconds: how long it may take before it's stopped (default 2 min, at most 10)",
			}),
		),
		run_in_background: Type.Optional(
			Type.Boolean({
				description: may
					? "Run it in the background (a server, a long build, a slow download): you get its id and output file at once, and a notice when it exits"
					: "Not in this turn: it can't run commands in the background",
			}),
		),
		description: Type.Optional(
			Type.String({
				description: "A few words for what it does, for its notice",
			}),
		),
	});

const MonitorParams = Type.Object({
	description: Type.String({
		description: "A few words for what it watches: each notice names it",
	}),
	command: Type.String({
		description:
			"A command whose every new line of output is an event (`tail -f`, a polling loop that prints only on change)",
	}),
	timeout_ms: Type.Optional(
		Type.Number({
			description:
				"How long it watches, in milliseconds: default 5 min, at most 60",
		}),
	),
});

const StopParams = Type.Object({
	task_id: Type.String({
		description: "The id (or an agent's name) of background work",
	}),
});

const firstLine = (text: string, max = 60) => {
	const line = text.trim().split("\n")[0] ?? "";
	return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};
const tail = (text: string) =>
	truncateTail(text, {
		maxLines: DEFAULT_MAX_LINES,
		maxBytes: DEFAULT_MAX_BYTES,
	}).content;

const isHostError = (error: unknown, code: string) =>
	error instanceof HostCallError && error.code === code;

const text = (value: string) => [{ type: "text" as const, text: value }];

/**
 * Commands and monitors as Claude Code has them, on the Dev's box: `bash` runs a command kept in the turn, or in the
 * background (`run_in_background`), and one that outlasts its timeout moves to the background rather than being
 * killed; `monitor` turns each new line of a command into a notice; `task_stop` stops any background work (an agent,
 * a command, a monitor). Background work is recorded with `BackgroundHost`: its output stays in its job log in the
 * box, and its notice reaches the chat when it ends. Given to the session as custom tools, so this `bash` takes the
 * place of pdev's.
 */
export const backgroundTools = (
	opts: BackgroundToolsOptions,
): ToolDefinition[] => commands(opts).tools;

/**
 * What became of a command or a monitor that a stopped step left with no result, for the step that goes on; undefined
 * for another tool's call. One that still runs is recorded if the stopped step did not get to it, so its end comes as
 * a notice; one kept in the turn is waited for within its timeout.
 */
export const interruptedCommand = (
	opts: BackgroundToolsOptions,
	call: InterruptedCall,
	signal?: AbortSignal,
): Promise<string | undefined> => commands(opts).interrupted(call, signal);

function commands(opts: BackgroundToolsOptions) {
	const limits: CommandLimits = { ...DEFAULT_COMMAND_LIMITS, ...opts.limits };
	const { box, background, sessionId } = opts;
	const may = opts.canBackground;
	const clamp = (value: number | undefined, fallback: number, max: number) =>
		Math.min(Math.max(limits.minMs, value ?? fallback), max);

	const commandsFull = `${limits.backgroundCommands} commands are running in the background already, the most at once. Don't retry: stop one you no longer need with \`task_stop\`, or wait for one's notice.`;
	const monitorsFull = `${limits.monitors} monitors are running already, the most at once. Don't retry: stop one you no longer need with \`task_stop\`, or wait for one's notice.`;
	const limitOf = (kind: "shell" | "monitor") =>
		kind === "shell" ? limits.backgroundCommands : limits.monitors;
	const hasRoomFor = async (kind: "shell" | "monitor") =>
		(await background.running(kind)) < limitOf(kind);
	/** Records a started process within its kind's limit; one refused, or not recorded, is stopped. */
	const recordWithin = async (
		record: Omit<Parameters<BackgroundHost["start"]>[0], "limit">,
	) => {
		const kill = () =>
			box.kill({ sessionId, jobId: record.id }).catch(() => {});
		try {
			if (await background.start({ ...record, limit: limitOf(record.kind) }))
				return true;
		} catch (error) {
			await kill();
			throw new Error(
				`It was stopped: its end could not be watched (${error instanceof Error ? error.message : String(error)}). Try it again.`,
			);
		}
		await kill();
		return false;
	};

	const monitorNote = (id: string) =>
		`you'll get a notice for its new lines. Keep working; don't poll or sleep. \`task_stop\` ${id} stops it.`;
	const backgroundNote = (id: string) =>
		`Its output goes to ${opts.outputFile(id)}. You'll get a notice when it exits: don't poll that file or sleep. Read it only when someone asks how it's going or you need a line from it (a server's "ready", say); \`task_stop\` ${id} stops it.`;

	/** One read of a process; asked again once when the box did not answer. Null when the box has no record of it. */
	async function readOutput(jobId: string, fromOffset: number, waitMs: number) {
		const ask = () => box.output({ sessionId, jobId, fromOffset, waitMs });
		try {
			return await ask().catch((error: unknown) => {
				if (isHostError(error, "offline")) return ask();
				throw error;
			});
		} catch (error) {
			if (isHostError(error, "NOT_FOUND")) return null;
			throw error;
		}
	}

	/** Reads a running process until it ends or `untilMs` passes; the output's head is dropped past a few windows. */
	async function follow(jobId: string, untilMs: number, signal?: AbortSignal) {
		let output = "";
		let offset = 0;
		for (;;) {
			const left = untilMs - Date.now();
			const read = await readOutput(
				jobId,
				offset,
				Math.max(0, Math.min(READ_WAIT_MS, left)),
			);
			if (!read)
				return {
					ended: true,
					read: { status: "lost", exitCode: null },
					output,
				} as const;
			output += read.chunk;
			if (output.length > 4 * DEFAULT_MAX_BYTES)
				output = output.slice(-2 * DEFAULT_MAX_BYTES);
			offset = read.nextOffset;
			if (read.status !== "running" && read.chunk === "")
				return { ended: true, read, output } as const;
			if (read.status !== "running") continue;
			if (signal?.aborted || Date.now() >= untilMs)
				return { ended: false, read, output } as const;
		}
	}

	/** Follows a command kept in the turn to its end or its timeout; past it the command moves to the background or is stopped. */
	async function keepInTurn(
		jobId: string,
		{ description, timeoutMs, signal }: KeptCommand,
	) {
		const kill = () => void box.kill({ sessionId, jobId }).catch(() => {});
		signal?.addEventListener("abort", kill, { once: true });
		try {
			if (signal?.aborted) {
				kill();
				throw new Error("Stopped: the turn was cancelled");
			}
			const run = await follow(jobId, Date.now() + timeoutMs, signal);
			if (signal?.aborted) {
				kill();
				throw new Error("Stopped: the turn was cancelled");
			}
			if (!run.ended) {
				const moved =
					may &&
					(await recordWithin({
						id: jobId,
						kind: "shell",
						description,
						lifeMs: limits.backgroundMs,
					}));
				if (!moved) {
					kill();
					throw new Error(
						`${tail(run.output)}\n\nCommand timed out after ${seconds(timeoutMs)} and was stopped.${may ? ` It couldn't move to the background: ${commandsFull}` : ""}`.trim(),
					);
				}
				const sofar = lastLines(run.output, 20);
				return {
					content: text(
						`Command didn't finish within its ${seconds(timeoutMs)} timeout, so it moved to the background with ID ${jobId}.${sofar ? `\n\nIts output so far:\n${sofar}` : ""}\n\n${backgroundNote(jobId)}`,
					),
					details: { backgroundTaskId: jobId },
				};
			}
			const output = tail(run.output) || "(no output)";
			if (run.read.status === "timed_out")
				throw new Error(
					`${output}\n\nCommand timed out after ${seconds(timeoutMs)} and was stopped.`,
				);
			if (run.read.status === "lost")
				throw new Error(
					`${output}\n\nCommand didn't finish: the box it ran in stopped. Check its effect before you repeat it.`,
				);
			const code = run.read.exitCode ?? 1;
			if (run.read.status !== "done" || code !== 0)
				throw new Error(`${output}\n\nCommand exited with code ${code}`);
			return { content: text(output), details: { exitCode: code } };
		} finally {
			signal?.removeEventListener("abort", kill);
		}
	}

	const backgroundLifeMs = (timeout: number | undefined) =>
		clamp(timeout, limits.backgroundMs, limits.backgroundMaxMs);
	const monitorLifeMs = (timeout: number | undefined) =>
		clamp(timeout, limits.monitorMs, limits.monitorMaxMs);
	const foregroundMs = (timeout: number | undefined) =>
		Math.min(
			clamp(timeout, limits.foregroundMs, limits.foregroundMaxMs),
			Math.max(limits.minMs, opts.stepLeftMs?.() ?? Infinity),
		);

	async function interrupted(call: InterruptedCall, signal?: AbortSignal) {
		if (call.name !== "bash" && call.name !== "monitor") return undefined;
		const watches = call.name === "monitor";
		const id = jobIdFor(sessionId, call.id);
		const inBackground = watches
			? `it is running with ID ${id}: ${monitorNote(id)}`
			: `it runs in the background with ID ${id}. ${backgroundNote(id)}`;
		const known = (await background.get(id))?.status === "running";
		const asked = call.arguments as {
			command?: string;
			description?: string;
			timeout?: number;
			timeout_ms?: number;
			run_in_background?: boolean;
		};
		const description =
			asked.description?.trim() || firstLine(asked.command ?? "");
		const job = await readOutput(id, 0, 0);
		if (!job)
			return "the box has no record of it: it never started, or the box was replaced since. Check its effect before you repeat it.";
		if (
			job.status === "running" &&
			(known || watches || asked.run_in_background)
		) {
			const recorded = await recordWithin({
				id,
				description,
				...(watches
					? {
							kind: "monitor",
							pattern: MONITOR_LINE_PATTERN,
							lifeMs: monitorLifeMs(asked.timeout_ms),
						}
					: { kind: "shell", lifeMs: backgroundLifeMs(asked.timeout) }),
			});
			return recorded
				? inBackground
				: `it was stopped. ${watches ? monitorsFull : commandsFull}`;
		}
		try {
			const run = await keepInTurn(id, {
				description,
				timeoutMs: foregroundMs(asked.timeout),
				signal,
			});
			const moved = run.details.backgroundTaskId !== undefined;
			return `${moved ? "" : "it ended with exit code 0. Its output:\n"}${run.content[0]?.text}`;
		} catch (error) {
			return error instanceof Error ? error.message : String(error);
		}
	}

	const bash: ToolDefinition<
		ReturnType<typeof bashParams>,
		{ backgroundTaskId?: string; exitCode?: number }
	> = {
		name: "bash",
		label: "bash",
		description: may
			? "Run a bash command in /agent, with this turn's env (so `dev` works). Kept in the turn it returns its output (the tail of a long one); one that outlasts its timeout moves to the background instead of being killed. With run_in_background (a server, a long build or download) you get its id and output file at once and a notice when it exits; `dev` stops working in it when this turn ends."
			: "Run a bash command in /agent, with this turn's env (so `dev` works). It returns its output (the tail of a long one); one that outlasts its timeout is stopped. This turn can't run commands in the background.",
		promptSnippet: may
			? "Run bash commands, in the background for long ones"
			: "Run bash commands",
		parameters: bashParams(may),
		async execute(toolCallId, params, signal) {
			const description =
				params.description?.trim() || firstLine(params.command);
			if (params.run_in_background && !may) throw new Error(NO_BACKGROUND);
			if (params.run_in_background) {
				if (!(await hasRoomFor("shell"))) throw new Error(commandsFull);
				const lifeMs = backgroundLifeMs(params.timeout);
				const job = await box.exec({
					callId: toolCallId,
					sessionId,
					command: params.command,
					description,
					notify: { exit: true },
					maxRuntimeMs: lifeMs,
				});
				const recorded = await recordWithin({
					id: job.jobId,
					kind: "shell",
					description,
					lifeMs,
				});
				if (!recorded) throw new Error(commandsFull);
				return {
					content: text(
						`Command running in the background with ID ${job.jobId}. ${backgroundNote(job.jobId)}`,
					),
					details: { backgroundTaskId: job.jobId },
				};
			}
			const timeoutMs = foregroundMs(params.timeout);
			// Past its timeout the box stops it, unless it moved to the background: then its life is the background's.
			const job = await box.exec({
				callId: toolCallId,
				sessionId,
				command: params.command,
				description,
				...(may
					? {
							notify: { exit: true },
							maxRuntimeMs: timeoutMs + limits.backgroundMs,
						}
					: { maxRuntimeMs: timeoutMs }),
			});
			return keepInTurn(job.jobId, { description, timeoutMs, signal });
		},
	};

	const monitor: ToolDefinition<typeof MonitorParams, { taskId: string }> = {
		name: "monitor",
		label: "Monitor",
		exposure: "deferred",
		description: `Watch a command in the background: each new line it prints reaches you as a notice, so you hear about a log line, a status change or a finished deploy without checking. Keep working, don't poll or sleep; a notice is the command's output, not someone's reply. Make the command print only what matters (\`tail -f log | grep --line-buffered ERROR\`, a loop that prints on change). It stops at its timeout (default 5 min, at most 60), after ${limits.monitorPerHour} notices in an hour, or with \`task_stop\`.`,
		promptSnippet: "Watch a command's output in the background",
		parameters: MonitorParams,
		async execute(toolCallId, params) {
			if (!may)
				throw new Error(
					"A monitor needs a chat's own turn (not another Dev's question).",
				);
			if (!(await hasRoomFor("monitor"))) throw new Error(monitorsFull);
			const lifeMs = monitorLifeMs(params.timeout_ms);
			const description =
				params.description.trim() || firstLine(params.command);
			const job = await box.exec({
				callId: toolCallId,
				sessionId,
				command: params.command,
				description,
				notify: { exit: true, linePattern: MONITOR_LINE_PATTERN },
				maxRuntimeMs: lifeMs,
			});
			const recorded = await recordWithin({
				id: job.jobId,
				kind: "monitor",
				description,
				pattern: MONITOR_LINE_PATTERN,
				lifeMs,
			});
			if (!recorded) throw new Error(monitorsFull);
			return {
				content: text(
					`Monitor started with ID ${job.jobId}: ${monitorNote(job.jobId)}`,
				),
				details: { taskId: job.jobId },
			};
		},
	};

	const stop: ToolDefinition<typeof StopParams, undefined> = {
		name: "task_stop",
		label: "Stop background work",
		exposure: "deferred",
		description:
			"Stop background work by id (an agent's name works too): an agent, a command or a monitor. No notice comes for it.",
		promptSnippet: "Stop background work",
		parameters: StopParams,
		async execute(_toolCallId, params) {
			const ref = params.task_id.trim();
			const record = await background.get(ref);
			if (!record) throw new Error(`No background work ${ref} in this chat.`);
			const stopped = await background.stop(record.id);
			if (!stopped)
				return {
					content: text(`${ref} isn't running (${record.status}).`),
					details: undefined,
				};
			return {
				content: text(
					`Stopped ${ref}.${stopped.said ? `\n\n${stopped.said}` : ""}`,
				),
				details: undefined,
			};
		},
	};

	return {
		tools: [bash, monitor, stop] as unknown as ToolDefinition[],
		interrupted,
	};
}

/** The tools' names, for the session's tool list. */
export const BACKGROUND_TOOLS = ["bash", "monitor", "task_stop"];
