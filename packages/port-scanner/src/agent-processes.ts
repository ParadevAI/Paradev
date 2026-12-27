import type { ProcessTableEntry } from "./scanner.ts";
import {
	readArguments,
	readLaunchIds,
	readStartTokens,
} from "./terminal-env.ts";

function ancestors(pid: number, parents: Map<number, number>) {
	const path = new Set<number>();
	let current: number | undefined = pid;
	while (current && current > 1 && !path.has(current)) {
		path.add(current);
		current = parents.get(current);
	}
	return path;
}

function forwardsArguments(
	launcher: string | string[],
	child: string | string[],
) {
	if (typeof launcher === "string" && typeof child === "string") {
		const suffix = ` ${child}`;
		return (
			child.length > 0 &&
			launcher.endsWith(suffix) &&
			launcher.slice(0, -suffix.length).includes("/")
		);
	}
	return (
		Array.isArray(launcher) &&
		Array.isArray(child) &&
		launcher[0]?.includes("/") &&
		child.length > 0 &&
		launcher.length === child.length + 1 &&
		child.every((value, i) => value === launcher[i + 1])
	);
}

export async function findAgentPids(
	table: ProcessTableEntry[],
	candidates: number[],
	bindings: Map<number, string>,
	chats: Map<number, "agent" | "adapter">,
	signal: AbortSignal,
) {
	const protectedPids = new Set<number>();
	if (!candidates.length) return protectedPids;
	const parents = new Map(table.map(({ pid, ppid }) => [pid, ppid]));
	const agents = new Set<number>();
	const launchers = new Set<number>();
	const register = (pid: number, isLauncher: boolean) => {
		for (const ancestor of ancestors(pid, parents)) protectedPids.add(ancestor);
		if (isLauncher) launchers.add(pid);
		else agents.add(pid);
	};
	for (const [pid, role] of chats) register(pid, role === "adapter");

	// The host binding can precede a readable environment or arrive after the first listener.
	const targets = new Set(candidates);
	for (const pid of candidates) {
		const parent = parents.get(pid);
		if (parent && parent > 1 && !chats.has(pid)) targets.add(parent);
	}
	const commands = new Map<number, string>();
	const ids = await readLaunchIds([...targets], signal, commands);
	const expected = new Map<
		string,
		{ pid: number; mode?: string; token?: string }
	>();
	const record = (id: string | null, member: number, fromBinding = false) => {
		if (!id || expected.has(id)) return;
		const match = /^(\d+)-\d+(?:-(child|exec)-([a-zA-Z0-9:]*))?$/.exec(id);
		if (!match) return;
		const [, rawPid, mode, token] = match;
		const pid = Number(rawPid);
		if (!parents.has(pid)) return;
		if (
			fromBinding
				? ancestors(pid, parents).has(member)
				: ancestors(member, parents).has(pid)
		)
			expected.set(id, { pid, mode, token });
	};
	for (const [member, id] of ids) record(id, member);
	for (const [root, id] of bindings) record(id, root, true);
	const tokens = await readStartTokens(
		[...expected.values()]
			.filter((launch) => launch.token)
			.map((launch) => launch.pid),
		signal,
	);
	for (const [id, { pid, mode, token }] of expected) {
		const actual = tokens.get(pid);
		if (token && actual && token !== actual) continue;
		// Older wrappers only supplied pid-epoch. An exec'd agent carries that
		// identity itself, a waiting wrapper only passes it to its child.
		const parent = parents.get(pid);
		if (!mode && parent && ids.get(parent) === id) continue;
		register(pid, mode ? mode === "child" : ids.get(pid) !== id);
	}
	for (const pid of targets) {
		const parent = parents.get(pid);
		if (parent && launchers.has(parent)) {
			agents.add(pid);
			protectedPids.add(pid);
		}
	}

	// A package launcher may spawn the native binary with all its arguments
	// instead of replacing itself. Follow that handoff only once.
	const delegated = candidates.flatMap((pid) => {
		const ppid = parents.get(pid);
		return ppid && agents.has(ppid) && !protectedPids.has(pid)
			? [{ pid, ppid }]
			: [];
	});
	if (delegated.length) {
		const args = await readArguments(
			[...new Set(delegated.flatMap(({ pid, ppid }) => [pid, ppid]))],
			commands,
			signal,
		);
		for (const { pid, ppid } of delegated) {
			const launcher = args.get(ppid);
			const child = args.get(pid);
			if (launcher && child && forwardsArguments(launcher, child))
				protectedPids.add(pid);
		}
	}
	return protectedPids;
}
