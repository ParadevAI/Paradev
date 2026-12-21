import {
	type AssistantMessage,
	fauxAssistantMessage,
	fauxToolCall,
} from "@earendil-works/pi-ai";

interface SystemEntry {
	role: string;
	content?: unknown;
	sections?: Record<string, string | null>;
	toolsAdded?: { name: string }[];
	toolsRemoved?: ({ name: string } | string)[];
}
/** A faux provider's context: the system messages carry the prompt and the tools. */
interface ToolContext {
	messages: readonly unknown[];
}

const systemEntries = (context: ToolContext) =>
	(context.messages as SystemEntry[]).filter((m) => m.role === "system");

function toolNames(context: ToolContext) {
	const names = new Set<string>();
	for (const entry of systemEntries(context)) {
		for (const tool of entry.toolsAdded ?? []) names.add(tool.name);
		for (const tool of entry.toolsRemoved ?? [])
			names.delete(typeof tool === "string" ? tool : tool.name);
	}
	return names;
}

function systemParts(context: ToolContext) {
	const sections = new Map<string, string>();
	const parts: string[] = [];
	for (const entry of systemEntries(context)) {
		const { content } = entry;
		if (typeof content === "string") parts.push(content);
		else if (Array.isArray(content))
			for (const block of content as { text?: string }[])
				parts.push(block.text ?? "");
		for (const [name, text] of Object.entries(entry.sections ?? {}))
			if (text === null) sections.delete(name);
			else sections.set(name, text);
	}
	return [...parts, ...sections.values()];
}

const call = (name: string, args: Record<string, unknown>) =>
	fauxAssistantMessage(
		[fauxToolCall(name, args as Parameters<typeof fauxToolCall>[1])],
		{ stopReason: "toolUse" },
	);
const say = (text: string) => fauxAssistantMessage(text);
/** Posts with `reply` where the turn isn't a chat turn, so `replying` won't post its final text. */
const reply = (text: string) => call("reply", { text });

export const hasTool = (context: ToolContext, name: string) =>
	toolNames(context).has(name);

const textOf = (content: unknown) =>
	typeof content === "string"
		? content
		: Array.isArray(content)
			? (content as { text?: string }[]).map((b) => b.text ?? "").join("")
			: "";
const userTexts = (context: ToolContext) =>
	(context.messages as { role: string; content?: unknown }[])
		.filter((m) => m.role === "user")
		.map((m) => textOf(m.content));

/** How many model calls a `slowly` helper makes before it answers, and how long each takes. */
const SLOW_ROUNDS = 5;
export const SLOW_STEP_MS = 4000;
/** The steps the model sends after `SLOW_STEP_MS`. */
export const slowSteps = new WeakSet<AssistantMessage>();

/**
 * A helper's run: its first input is `Task: …`, a later one is its Dev's message to it.
 * A task with `slowly` works for a while first, so its Dev can reach or stop it while it works.
 * A task with `run: <command>` or `run with timeout <ms>: <command>` runs it with `bash` first and answers with its output.
 * It answers with its task and the last thing its Dev told it.
 */
export function helperStep(context: ToolContext): AssistantMessage | undefined {
	const users = userTexts(context);
	if (!users[0]?.startsWith("Task: ")) return undefined;
	const task = firstLine(users[0].slice("Task: ".length));
	const command =
		/\brun with timeout (\d+): (.+)$/.exec(task) ?? /\brun: ()(.+)$/.exec(task);
	if (command) {
		const results = (
			context.messages as { role: string; content?: unknown }[]
		).filter((message) => message.role === "toolResult");
		const output = results.at(-1);
		if (!output)
			return call("bash", {
				command: command[2],
				...(command[1] ? { timeout: Number(command[1]) } : {}),
			});
		return say(`Done: ${firstLine(textOf(output.content))}`);
	}
	const sinceLast = (context.messages as { role: string }[])
		.slice(
			(context.messages as { role: string }[])
				.map((m) => m.role)
				.lastIndexOf("user") + 1,
		)
		.filter((m) => m.role === "assistant").length;
	if (/\bslowly\b/i.test(task) && sinceLast < SLOW_ROUNDS) {
		const step = call("ls", { path: "." });
		slowSteps.add(step);
		return step;
	}
	const heard = users.length > 1 ? lastLine(users.at(-1)!) : "";
	return say(`Done: ${task}${heard ? ` (heard: ${heard})` : ""}`);
}

/**
 * `note about my owner: <text>`: saves the text with `update_owner_notes` where the turn offers it (the owner's 1:1),
 * else says it can't. Checked before another Dev's question is answered, so an ask turn can try it too.
 */
export function ownerNoteStep(
	context: ToolContext,
	message: string,
	results: string[],
): AssistantMessage | undefined {
	const note = /^note about my owner: (.+)$/m.exec(message)?.[1];
	if (!note) return undefined;
	if (!hasTool(context, "update_owner_notes"))
		return say("I can't change my owner's notes here.");
	return results.length === 0
		? call("update_owner_notes", { text: note })
		: say(`Noted about you: ${firstLine(results[0]!)}`);
}

/** How the input starts when a turn goes on after the agents it kept (see subagents' waitedInput). */
const WAITED = "(Agents you kept in this turn";

/**
 * A turn going on after the agents it kept. For "with subagents": after the planner, a writer kept in the turn;
 * after the writer, its result as the reply. For "start helper <name> and wait": what came of the helper, its
 * result or its move to the background, as the reply.
 */
export function waitedStep(
	context: ToolContext,
	results: string[],
): AssistantMessage | undefined {
	const users = userTexts(context);
	if (!users.at(-1)?.startsWith(WAITED)) return undefined;
	let askedAt = users.length - 1;
	while (askedAt >= 0 && users[askedAt]?.startsWith(WAITED)) askedAt--;
	const asked = users[askedAt] ?? "";
	const result = firstLine(users.at(-1)!.split("\n\n").slice(1).join("\n\n"));
	const kept = /^start helper ([\w-]+) and wait: /m.exec(asked);
	if (kept)
		return results.length > 0 ? say("") : reply(`Helper ${kept[1]}: ${result}`);
	if (!/\bwith subagents\b/i.test(asked)) return undefined;
	if (results.length > 0) return say("");
	const waits = users.length - 1 - askedAt;
	return waits === 1
		? call("agent", {
				description: "write it up",
				prompt: `Write this plan up for the chat: ${result}`,
				run_in_background: false,
			})
		: reply(result);
}

/** Calls a deferred tool, loading it with `tool_search` first when it isn't loaded yet. */
function deferred(
	context: ToolContext,
	results: string[],
	name: string,
	args: Record<string, unknown>,
	answer: (output: string) => AssistantMessage,
) {
	if (results.length === 0)
		return hasTool(context, name)
			? call(name, args)
			: call("tool_search", { query: name, limit: 3 });
	const searched =
		results.length === 1 && /^Loaded \d+ tools?\b/.test(results[0]!);
	return searched ? call(name, args) : answer(results.at(-1)!);
}

const firstLine = (text: string) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.find((line) => line.length > 0) ?? "";
const lastLine = (text: string) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0)
		.at(-1) ?? "";

/** The last line of the prompt part that holds the instructions: their own headings are inside it. */
function instructions(parts: string[]) {
	const heading = /^## Your (?:owner's )?instructions/m;
	const part = parts.find((text) => heading.test(text));
	if (!part) return null;
	return lastLine(
		part.slice(part.search(heading)).split("\n").slice(1).join("\n"),
	);
}

/**
 * One tool path per message, for trying the loop by hand with the keyless model:
 * - `run: <command>`: runs it with `bash` and replies with its output.
 * - `write <path>: <text>`, `read <path>`, `edit <path>: <old> -> <new>`: the file tools.
 * - "what do your instructions say": answers from the owner's instructions in its prompt.
 * - `use the <name> skill`: loads it (`load_skill`, or reads its SKILL.md in a box) and runs the script it names.
 * - "list my paradev tasks": finds the Paradev app's tool with `tool_search` and calls it.
 * - `in the background: <command>`: starts it as a background job and replies; its notice turn reads the job's
 *   output file and replies with the end and the file's first line.
 * - `in the background with timeout <ms>: <command>`: the same, with that limit on its life.
 * - `ask me: <question>`: a question card; the answer's turn replies with what was chosen.
 * - `connect <app>`: calls the app's `authenticate` tool, which shows the connect card when it isn't connected.
 * - `connect twice <app>`: calls the app's `authenticate` tool twice in one step.
 * - `quote me: <text>`: replies with the text, quoting the message the turn's input names.
 * - `start helper <name>: <task>`: starts a helper in the background (`agent`); `start helper <name> and wait: <task>`
 *   keeps it in the turn and replies with its result, or with its move to the background past 2 minutes; `list helpers` calls `list_agents`;
 *   `tell <name>: <message>` calls `send_message`; `stop <id or name>` calls `task_stop`.
 * - `watch: <command>`: watches it with `monitor`.
 * - `run with timeout <ms>: <command>`: runs it with `bash` and that timeout.
 * - `search chats: <words>`: searches past chats (`search_chats`, or `dev chat search` in a box) and replies with what it found.
 * - `report event: <told|did|skipped> <note>`: calls `report_event` in an automation's turn, then ends quietly.
 * Undefined for any other message.
 */
export function toolPathStep(
	context: ToolContext,
	message: string,
	results: string[],
): AssistantMessage | undefined {
	const n = results.length;
	if (message.startsWith("## Background notice")) {
		const tasks = [
			...message.matchAll(
				/<task-notification>([\s\S]*?)<\/task-notification>/g,
			),
		].map(([, task]) => {
			const tag = (name: string) =>
				new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(task!)?.[1];
			return lastLine(tag("result") ?? tag("summary") ?? task!);
		});
		const ended =
			tasks.length > 0
				? tasks.join("; ")
				: lastLine(
						/<output>([\s\S]*?)<\/output>/.exec(message)?.[1] ??
							/Its output[^\n]*:\n([\s\S]*)$/.exec(message)?.[1] ??
							message,
					);
		const file = /<output-file>(.+?)<\/output-file>/.exec(message)?.[1];
		if (file && n === 0) return call("read", { path: file });
		const head = file ? `. Its log starts: ${firstLine(results[0]!)}` : "";
		return n === (file ? 1 : 0)
			? reply(`Background work ended: ${ended}${head}`)
			: say("");
	}
	if (message.startsWith("## Answer to your question")) {
		const answer = /(?:chose|said|wrote): (.+)$/m.exec(message)?.[1];
		return say(`Thanks, noted: ${answer ?? "no answer"}`);
	}
	const run = /^run: (.+)$/m.exec(message);
	if (run)
		return n === 0
			? call("bash", { command: run[1] })
			: say(`Output: ${results[0]!.trim()}`);
	const write = /^write (\S+): (.+)$/m.exec(message);
	if (write)
		return n === 0
			? call("write", { path: write[1], content: `${write[2]}\n` })
			: say(`Wrote ${write[1]}: ${firstLine(results[0]!)}`);
	const read = /^read (\S+)$/m.exec(message);
	if (read)
		return n === 0
			? call("read", { path: read[1] })
			: say(`The first line of ${read[1]}: ${firstLine(results[0]!)}`);
	const edit = /^edit (\S+): (.+?) -> (.+)$/m.exec(message);
	if (edit)
		return n === 0
			? call("edit", {
					path: edit[1],
					edits: [{ oldText: edit[2], newText: edit[3] }],
				})
			: say(`Edited ${edit[1]}: ${firstLine(results[0]!)}`);
	if (/\bwhat do your instructions say\b/i.test(message)) {
		const line = instructions(systemParts(context));
		return say(
			line ? `My instructions end with: ${line}` : "I have no instructions.",
		);
	}
	const skill = /^use the (\S+) skill$/m.exec(message)?.[1];
	if (skill) {
		if (n === 0)
			return hasTool(context, "load_skill")
				? call("load_skill", { name: skill })
				: call("read", { path: `/agent/skills/${skill}/SKILL.md` });
		const folder =
			/Its files are in (\S+?)\.?$/m.exec(results[0]!)?.[1] ??
			`/agent/skills/${skill}`;
		const script = /(?:^|[\s`(])((?:scripts\/)?[\w.-]+\.sh)\b/m.exec(
			results[0]!,
		)?.[1];
		if (n === 1 && script)
			return call("bash", { command: `sh ${folder}/${script}` });
		if (n === 1) return say(`Loaded ${skill}; it has no script to run.`);
		return say(`${skill} said: ${results[1]!.trim()}`);
	}
	if (/\blist my paradev tasks\b/i.test(message)) {
		if (n === 0)
			return call("tool_search", { query: "paradev tasks list", limit: 3 });
		const tool = /mcp__paradev__tasks_list\b/.exec(results[0]!)?.[0];
		if (n === 1)
			return tool
				? call(tool, {})
				: say(`I found no Paradev tasks tool: ${results[0]!.slice(0, 200)}`);
		return say(`Paradev answered: ${results[1]!.trim().slice(0, 300)}`);
	}
	const background = /^in the background: (.+)$/m.exec(message)?.[1];
	if (background)
		return n === 0
			? call("bash", { command: background, run_in_background: true })
			: say(`Started it in the background. ${firstLine(results[0]!)}`);
	const limited = /^in the background with timeout (\d+): (.+)$/m.exec(message);
	if (limited)
		return n === 0
			? call("bash", {
					command: limited[2],
					run_in_background: true,
					timeout: Number(limited[1]),
				})
			: say(`Started it in the background. ${firstLine(results[0]!)}`);
	const timed = /^run with timeout (\d+): (.+)$/m.exec(message);
	if (timed)
		return n === 0
			? call("bash", { command: timed[2], timeout: Number(timed[1]) })
			: say(`Output: ${results[0]!.trim()}`);
	const kept = /^start helper ([\w-]+) and wait: (.+)$/m.exec(message);
	if (kept)
		return n === 0
			? call("agent", {
					description: kept[2]!.split(" ").slice(0, 4).join(" "),
					prompt: kept[2],
					name: kept[1],
					run_in_background: false,
				})
			: say(`Helper ${kept[1]}: ${firstLine(results[0]!)}`);
	const helper = /^start helper ([\w-]+): (.+)$/m.exec(message);
	if (helper)
		return n === 0
			? call("agent", {
					description: helper[2]!.split(" ").slice(0, 4).join(" "),
					prompt: helper[2],
					name: helper[1],
				})
			: say(`Started helper ${helper[1]}: ${firstLine(results[0]!)}`);
	if (/^list helpers$/m.test(message))
		return deferred(context, results, "list_agents", {}, (out) =>
			say(`Helpers: ${out.trim().slice(0, 400)}`),
		);
	const tell = /^tell ([\w-]+): (.+)$/m.exec(message);
	if (tell)
		return n === 0
			? call("send_message", { to: tell[1], message: tell[2] })
			: say(`Told ${tell[1]}: ${firstLine(results[0]!)}`);
	const stop = /^stop (\S+)$/m.exec(message)?.[1];
	if (stop)
		return deferred(context, results, "task_stop", { task_id: stop }, (out) =>
			say(`Stopped ${stop}: ${firstLine(out)}`),
		);
	const watch = /^watch: (.+)$/m.exec(message)?.[1];
	if (watch)
		return deferred(
			context,
			results,
			"monitor",
			{ description: "the watched command", command: watch },
			(out) => say(`Watching it: ${firstLine(out)}`),
		);
	const searched = /^search chats: (.+)$/m.exec(message)?.[1];
	if (searched) {
		if (n > 0)
			return say(
				`Found in past chats: ${results[0]!.replace(/\s+/g, " ").trim().slice(0, 400)}`,
			);
		return hasTool(context, "search_chats")
			? call("search_chats", { query: searched })
			: call("bash", {
					command: `dev chat search '${searched.replace(/'/g, "'\\''")}'`,
				});
	}
	const question = /^ask me: (.+)$/m.exec(message)?.[1];
	if (question)
		return n === 0
			? call("question", {
					questions: [
						{ question, options: [{ label: "Yes" }, { label: "No" }] },
					],
				})
			: say("");
	const reported = /^report event: (told|did|skipped) (.+)$/m.exec(message);
	if (reported)
		return n === 0
			? call("report_event", { status: reported[1], note: reported[2] })
			: say("");
	const quoted = /^quote me: (.+)$/m.exec(message)?.[1];
	if (quoted) {
		const replyTo = /\bMessage id: (#[0-9a-f]{8})/.exec(message)?.[1];
		return n === 0 ? call("reply", { text: quoted, replyTo }) : say("");
	}
	const twice = /^connect twice (\S+)$/m.exec(message)?.[1];
	if (twice) {
		if (n === 0)
			return call("tool_search", { query: `${twice} authenticate`, limit: 5 });
		const tool = new RegExp(`mcp__\\w*${twice}\\w*__authenticate\\b`, "i").exec(
			results[0]!,
		)?.[0];
		if (n > 1) return say("");
		return tool
			? fauxAssistantMessage([fauxToolCall(tool, {}), fauxToolCall(tool, {})], {
					stopReason: "toolUse",
				})
			: say(`I found no ${twice} tool: ${results[0]!.slice(0, 200)}`);
	}
	const app = /^connect (\S+)$/m.exec(message)?.[1];
	if (app) {
		if (n === 0)
			return call("tool_search", { query: `${app} authenticate`, limit: 5 });
		const tool = new RegExp(`mcp__\\w*${app}\\w*__authenticate\\b`, "i").exec(
			results[0]!,
		)?.[0];
		if (n === 1)
			return tool
				? call(tool, {})
				: say(`I found no ${app} tool: ${results[0]!.slice(0, 200)}`);
		return say("");
	}
	return undefined;
}
