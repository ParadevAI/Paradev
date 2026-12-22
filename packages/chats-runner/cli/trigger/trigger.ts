import { readFileSync } from "node:fs";
import {
	appsText,
	eventsText,
	eventText,
	type OwnTrigger,
	type TriggerApps,
	type TriggerEventDetail,
	type TriggerEvents,
	type TriggerList,
	triggersText,
	triggerText,
} from "@superset/dev-runtime/triggers";

export const TRIGGER_HELP = `  dev trigger apps                what a trigger can listen to: your connected accounts, and each app's events with their --config fields; schedule is one of them
  dev trigger list [--limit N] [--offset N]  id, title, app and account, events today, paused or not (default 25, max 200)
  dev trigger add <app> --event <SLUG> [--account <label|id>] [--config key=value ...] --title <t> (--instructions <text> | --instructions-file <path>)
                                  each event comes to you as a turn in this chat
      dev trigger add slack --event message_in_channel --config "channels=#support" --title "Watch #support" --instructions "Tell the chat about new questions."
      dev trigger add schedule --config "rrule=FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0" --config timezone=Europe/Berlin --title "Morning digest" --instructions "Sum up yesterday."
  dev trigger update <id> [--title <t>] [--instructions <text> | --instructions-file <path>] [--config key=value ...]  the config you give replaces the old config
  dev trigger pause|resume <id>   paused: events are dropped
  dev trigger remove <id>
  dev trigger events [<id>] [--since 30m|12h|1d|7d|<ISO time>] [--limit N] [--offset N]  what came in and what you did (default --since 1d, default 50, max 200); the id tasks is Task updates
  dev trigger event <id>          one event in full: its link, your note, its run and what came in (the full id or its first 8 characters)`;

const FLAGS: Record<string, string[]> = {
	apps: [],
	list: ["--limit", "--offset"],
	add: [
		"--event",
		"--account",
		"--config",
		"--title",
		"--instructions",
		"--instructions-file",
	],
	update: ["--title", "--instructions", "--instructions-file", "--config"],
	pause: [],
	resume: [],
	remove: [],
	events: ["--since", "--limit", "--offset"],
	event: [],
};

type Call = (path: string, body?: unknown) => Promise<unknown>;

interface Args {
	words: string[];
	flags: Map<string, string[]>;
}

function parse(verb: string, args: string[]): Args {
	const known = FLAGS[verb] ?? [];
	const words: string[] = [];
	const flags = new Map<string, string[]>();
	for (let i = 0; i < args.length; i++) {
		const arg = args[i] ?? "";
		if (!arg.startsWith("--")) {
			words.push(arg);
			continue;
		}
		if (!known.includes(arg))
			throw new Error(
				`dev trigger ${verb} has no ${arg}${known.length ? `: it takes ${known.join(", ")}` : ""}`,
			);
		const value = args[++i];
		if (value === undefined) throw new Error(`Missing a value after ${arg}`);
		const given = flags.get(arg) ?? [];
		if (given.length && arg !== "--config") throw new Error(`Give ${arg} once`);
		flags.set(arg, [...given, value]);
	}
	return { words, flags };
}

/** One value for each key; a key given again adds to a list. */
function configOf(pairs: string[] | undefined) {
	if (!pairs) return undefined;
	const config: Record<string, string | string[]> = {};
	for (const pair of pairs) {
		const at = pair.indexOf("=");
		if (at < 1)
			throw new Error(
				`--config takes key=value, e.g. --config "channels=#support", not "${pair}"`,
			);
		const key = pair.slice(0, at).trim();
		const value = pair.slice(at + 1).trim();
		const before = config[key];
		config[key] = before === undefined ? value : [before, value].flat();
	}
	return config;
}

function instructionsOf(flags: Args["flags"]): string | undefined {
	const text = flags.get("--instructions")?.[0];
	const path = flags.get("--instructions-file")?.[0];
	if (text !== undefined && path !== undefined)
		throw new Error("Give --instructions or --instructions-file, not both");
	if (path === undefined) return text;
	try {
		return readFileSync(path, "utf8").trim();
	} catch {
		throw new Error(`Cannot read ${path}: give a file with the instructions`);
	}
}

function onlyWord({ words }: Args, missing: string): string {
	const [word, ...others] = words;
	if (!word) throw new Error(missing);
	if (others.length)
		throw new Error(
			`"${others.join(" ")}" is too much: put quotes around text`,
		);
	return word;
}

const query = (flags: Args["flags"], more: Record<string, string> = {}) => {
	const params = new URLSearchParams(more);
	for (const [name, [value]] of flags)
		if (value !== undefined) params.set(name.slice(2), value);
	return params.size ? `?${params}` : "";
};

async function add(args: Args, call: Call): Promise<string> {
	const app = onlyWord(
		args,
		"Missing the app: dev trigger add <app> … (dev trigger apps lists them)",
	);
	const { flags } = args;
	const event = flags.get("--event")?.[0];
	const title = flags.get("--title")?.[0];
	const instructions = instructionsOf(flags);
	if (!event && app !== "schedule")
		throw new Error(
			`Missing --event: which event of ${app} (dev trigger apps lists them)`,
		);
	if (!title) throw new Error("Missing --title: a few words for people");
	if (!instructions)
		throw new Error(
			"Missing --instructions (or --instructions-file): what you do with each event",
		);
	const account = flags.get("--account")?.[0];
	const config = configOf(flags.get("--config"));
	const added = (await call("/cli/triggers", {
		app,
		...(event ? { event } : {}),
		...(account ? { account } : {}),
		...(config ? { config } : {}),
		title,
		instructions,
	})) as OwnTrigger;
	return `Added ${triggerText(added)}`;
}

async function update(
	id: string,
	{ flags }: Args,
	call: Call,
): Promise<string> {
	const title = flags.get("--title")?.[0];
	const instructions = instructionsOf(flags);
	const config = configOf(flags.get("--config"));
	if (title === undefined && instructions === undefined && !config)
		throw new Error(
			"Nothing to change: give --title, --instructions, --instructions-file or --config",
		);
	const changed = (await call(`/cli/triggers/${id}/update`, {
		...(title !== undefined ? { title } : {}),
		...(instructions !== undefined ? { instructions } : {}),
		...(config ? { config } : {}),
	})) as OwnTrigger;
	return `Changed ${triggerText(changed)}`;
}

/** `dev trigger`: what it prints. */
export async function triggerCommand(
	[verb = "help", ...rest]: string[],
	call: Call,
): Promise<string> {
	if (["help", "--help", "-h"].includes(verb) || rest.includes("--help"))
		return `Usage:\n${TRIGGER_HELP}`;
	if (!Object.hasOwn(FLAGS, verb))
		throw new Error(
			`No dev trigger ${verb}. The verbs: ${Object.keys(FLAGS).join(", ")}`,
		);
	const args = parse(verb, rest);
	if (verb === "add") return add(args, call);
	if (verb === "apps" || verb === "list") {
		if (args.words.length)
			throw new Error(`dev trigger ${verb} takes no "${args.words[0]}"`);
		return verb === "apps"
			? appsText((await call("/cli/triggers/apps")) as TriggerApps)
			: triggersText(
					(await call(`/cli/triggers${query(args.flags)}`)) as TriggerList,
				);
	}
	if (verb === "events") {
		const only = args.words.length ? onlyWord(args, "") : undefined;
		return eventsText(
			(await call(
				`/cli/triggers/events${query(args.flags, only ? { id: only } : {})}`,
			)) as TriggerEvents,
		);
	}
	const id = encodeURIComponent(
		onlyWord(
			args,
			verb === "event"
				? "Missing the id: dev trigger event <id> (dev trigger events lists them)"
				: `Missing the id: dev trigger ${verb} <id> (dev trigger list shows them)`,
		),
	);
	if (verb === "event")
		return eventText(
			(await call(`/cli/triggers/events/${id}`)) as TriggerEventDetail,
		);
	if (verb === "update") return update(id, args, call);
	if (verb === "remove") {
		await call(`/cli/triggers/${id}/remove`, {});
		return "Removed.";
	}
	const switched = (await call(
		`/cli/triggers/${id}/${verb}`,
		{},
	)) as OwnTrigger;
	return `${verb === "pause" ? "Paused" : "Resumed"} ${triggerText(switched)}`;
}
