import {
	type SentToThread,
	type StoppedThread,
	sentText,
	stoppedText,
	THREAD_STATES,
	type ThreadList,
	type ThreadMessages,
	threadMessagesText,
	threadsText,
} from "@superset/dev-runtime/threads";

export const THREAD_HELP = `  dev thread list [--status ${THREAD_STATES.join("|")}] [--limit N] [--offset N]  this chat's threads: id, title, state, what it is for, last activity (default 25, max 200)
  dev thread read <id> [--limit N]  its latest messages and open questions (default 20, max 200)
  dev thread send <id> "<message>"  your message there (or - to read it from stdin); the thread's Dev acts on it
  dev thread start "<message>"    a new thread where you work on the message
  dev thread stop <id>            ends your work that runs or waits there
                                  only from the chat's main conversation; an id is the full one or its first 8 characters`;

const FLAGS: Record<string, string[]> = {
	list: ["--status", "--limit", "--offset"],
	read: ["--limit"],
	send: [],
	start: [],
	stop: [],
};

type Call = (path: string, body?: unknown) => Promise<unknown>;
type ReadText = (words: string[]) => Promise<string>;

function parse(verb: string, args: string[]) {
	const known = FLAGS[verb] ?? [];
	const words: string[] = [];
	const query = new URLSearchParams();
	for (let i = 0; i < args.length; i++) {
		const arg = args[i] ?? "";
		if (!arg.startsWith("--")) {
			words.push(arg);
			continue;
		}
		if (!known.includes(arg))
			throw new Error(
				`dev thread ${verb} has no ${arg}${known.length ? `: it takes ${known.join(", ")}` : ""}`,
			);
		const value = args[++i];
		if (value === undefined) throw new Error(`Missing a value after ${arg}`);
		query.set(arg.slice(2), value);
	}
	return { words, query: query.size ? `?${query}` : "" };
}

const missingId = (verb: string) =>
	new Error(
		`Missing the id: dev thread ${verb} <id> (dev thread list shows them)`,
	);

/** `dev thread`: what it prints. */
export async function threadCommand(
	[verb = "help", ...rest]: string[],
	call: Call,
	readText: ReadText,
): Promise<string> {
	if (["help", "--help", "-h"].includes(verb) || rest[0] === "--help")
		return `Usage:\n${THREAD_HELP}`;
	if (!Object.hasOwn(FLAGS, verb))
		throw new Error(
			`No dev thread ${verb}. The verbs: ${Object.keys(FLAGS).join(", ")}`,
		);
	if (verb === "start") {
		const text = await readText(rest);
		if (!text)
			throw new Error('Missing the message: dev thread start "<message>"');
		return sentText(
			"Started",
			(await call("/cli/threads", { text })) as SentToThread,
		);
	}
	if (verb === "send") {
		const [id, ...words] = rest;
		if (!id) throw missingId(verb);
		const text = await readText(words);
		if (!text)
			throw new Error('Missing the message: dev thread send <id> "<message>"');
		return sentText(
			"Sent to",
			(await call(`/cli/threads/${encodeURIComponent(id)}/messages`, {
				text,
			})) as SentToThread,
		);
	}
	const { words, query } = parse(verb, rest);
	if (verb === "list") {
		if (words.length) throw new Error(`dev thread list takes no "${words[0]}"`);
		return threadsText((await call(`/cli/threads${query}`)) as ThreadList);
	}
	const [id, ...others] = words;
	if (!id) throw missingId(verb);
	if (others.length)
		throw new Error(
			`dev thread ${verb} takes one id, not "${words.join(" ")}"`,
		);
	const path = `/cli/threads/${encodeURIComponent(id)}`;
	return verb === "read"
		? threadMessagesText(
				(await call(`${path}/messages${query}`)) as ThreadMessages,
			)
		: stoppedText((await call(`${path}/stop`, {})) as StoppedThread);
}
