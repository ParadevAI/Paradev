import { dirname, isAbsolute, sep } from "node:path";
import { buildProcessTrees, type ProcessTableEntry } from "./scanner.ts";
import {
	type LaunchCommand,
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

// Empty arguments alone cannot distinguish a package handoff from a server.
// Require the native binary to be shipped alongside the launch script.
function samePackage(script: string, executable: string) {
	if (!isAbsolute(script) || !isAbsolute(executable)) return false;
	const dir = dirname(script);
	if (dir === sep) return false;
	if (dirname(executable) === dir) return true;
	const root = dir.endsWith("/bin") ? dirname(dir) : dir;
	return (
		root !== sep && executable.startsWith(`${root}${sep}node_modules${sep}`)
	);
}

function forwardsArguments(launcher: LaunchCommand, child: LaunchCommand) {
	const source = launcher.args;
	const target = child.args;
	if (typeof source === "string" && typeof target === "string") {
		if (!target) return samePackage(source, child.executable);
		const suffix = ` ${target}`;
		return (
			source.endsWith(suffix) && source.slice(0, -suffix.length).includes("/")
		);
	}
	if (
		!Array.isArray(source) ||
		!Array.isArray(target) ||
		source.length !== target.length + 1 ||
		!source[0]?.includes("/")
	)
		return false;
	return target.length === 0
		? samePackage(source[0], child.executable)
		: target.every((arg, i) => source[i + 1] === arg);
}

export async function findAgentPids(
	table: ProcessTableEntry[],
	candidates: number[],
	markers: string[],
	chats: Map<number, "agent" | "adapter">,
	signal: AbortSignal,
	closing = false,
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

	const targets = new Set(candidates);
	for (const pid of candidates) {
		const parent = parents.get(pid);
		if (parent && parent > 1 && !chats.has(pid)) targets.add(parent);
	}
	if (closing) {
		for (const tree of buildProcessTrees(table, candidates).values()) {
			for (const pid of tree) targets.add(pid);
		}
	} else {
		// Waiting wrappers may only expose their identity in a child's initial
		// environment. Limit this legacy fallback on periodic scans.
		const listeners = new Set(candidates);
		let remaining = 16;
		for (const { pid, ppid } of table) {
			if (!listeners.has(ppid) || targets.has(pid)) continue;
			targets.add(pid);
			if (--remaining === 0) break;
		}
	}
	const commands = new Map<number, string>();
	const ids = await readLaunchIds([...targets], signal, commands);
	const expected = new Set<string>();
	for (const [member, id] of ids) {
		if (
			!id ||
			expected.has(id) ||
			!/^\d+-\d+(?:-(?:child|exec)-[a-zA-Z0-9:]*)?$/.test(id)
		)
			continue;
		const pid = Number(id.split("-")[0]);
		if (parents.has(pid) && ancestors(member, parents).has(pid))
			expected.add(id);
	}
	const launches = [...new Set([...expected, ...markers])].map((id) => {
		const [pid, , mode, token] = id.split("-");
		return { id, pid: Number(pid), mode, token };
	});
	const tokens = await readStartTokens(
		launches.filter((launch) => launch.token).map((launch) => launch.pid),
		signal,
	);
	for (const { id, pid, mode, token } of launches) {
		const actual = tokens.get(pid);
		// Only a live environment can justify PID-only fallback. Disk markers
		// must match a kernel start token even when a PID has been reused.
		if (token && actual && actual !== token) continue;
		if (!actual && !expected.has(id)) continue;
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
