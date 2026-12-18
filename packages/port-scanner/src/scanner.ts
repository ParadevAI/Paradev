import { execFile } from "node:child_process";
import os from "node:os";
import { promisify } from "node:util";
import pidtree from "pidtree";
import {
	EXEC_TIMEOUT_MS,
	lsofCommand,
	psCommand,
	runTolerant,
} from "./exec.ts";
import { getListeningPortsLinuxProcfs } from "./procfs.ts";

const execFileAsync = promisify(execFile);

export interface PortInfo {
	port: number;
	pid: number;
	address: string;
	processName: string;
}

export interface SystemPortInfo extends PortInfo {
	socketId?: string;
}

export interface ProcessTableEntry {
	pid: number;
	ppid: number;
	identity?: string;
}

/**
 * One system-wide process-table read. Each read spawns a full `ps` (or
 * `wmic` through pidtree on Windows), so a scan reads the table once and
 * derives everything (session trees, detached-process attribution) from that
 * single snapshot.
 *
 * Throws when the table can't be read, so callers can keep previous state
 * instead of treating every session as exited.
 */
export async function readProcessTable({
	includeIdentity = false,
	signal,
}: {
	includeIdentity?: boolean;
	signal?: AbortSignal;
} = {}): Promise<ProcessTableEntry[]> {
	const platform = os.platform();
	if (platform !== "win32") {
		return readProcessTablePs(includeIdentity && platform === "darwin", signal);
	}
	const table = await pidtree(-1, { advanced: true });
	return table.map(({ pid, ppid }) => ({ pid, ppid }));
}

async function readProcessTablePs(
	includeIdentity: boolean,
	signal?: AbortSignal,
): Promise<ProcessTableEntry[]> {
	const observedAt = Date.now();
	const { stdout } = await execFileAsync(
		psCommand(),
		[
			"-A",
			"-o",
			includeIdentity ? "pid=,ppid=,lstart=,uid=,ucomm=" : "pid=,ppid=",
		],
		{
			maxBuffer: 10 * 1024 * 1024,
			timeout: EXEC_TIMEOUT_MS,
			signal,
			...(includeIdentity && {
				env: { ...process.env, LC_ALL: "C", TZ: "UTC" },
			}),
		},
	);
	return includeIdentity
		? parseProcessTableWithIdentity(stdout, observedAt)
		: parseProcessTable(stdout);
}

export function parseProcessTableWithIdentity(
	output: string,
	observedAt: number,
): ProcessTableEntry[] {
	const table: ProcessTableEntry[] = [];
	for (const line of output.split("\n")) {
		const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
		if (!match) continue;
		const entry: ProcessTableEntry = {
			pid: Number(match[1]),
			ppid: Number(match[2]),
		};
		const metadata = match[3]?.match(
			/^(\w+\s+\w+\s+\d+\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(\d+)\s+(\S.*)$/,
		);
		const startedAt = metadata ? Date.parse(`${metadata[1]} UTC`) : NaN;
		// ps rounds to seconds. A replacement PID could share this start time
		// if the original process was observed in the same second it started.
		if (metadata && startedAt + 1_000 <= observedAt) {
			entry.identity = JSON.stringify([
				startedAt,
				entry.ppid,
				metadata[2],
				metadata[3],
			]);
		}
		table.push(entry);
	}
	return table;
}

export function parseProcessTable(output: string): ProcessTableEntry[] {
	const table: ProcessTableEntry[] = [];
	for (const line of output.split("\n")) {
		const match = line.match(/^\s*(\d+)\s+(\d+)\s*$/);
		if (match?.[1] && match[2]) {
			table.push({ pid: Number(match[1]), ppid: Number(match[2]) });
		}
	}
	return table;
}

/**
 * Get the process tree (root + descendants) for each of the given root PIDs
 * from a process-table snapshot. Roots that are not in the table are absent
 * from the returned map.
 */
export function buildProcessTrees(
	table: ProcessTableEntry[],
	rootPids: number[],
): Map<number, number[]> {
	const trees = new Map<number, number[]>();
	if (rootPids.length === 0) return trees;

	const childrenByPpid = new Map<number, number[]>();
	const alivePids = new Set<number>();
	for (const { pid, ppid } of table) {
		alivePids.add(pid);
		const siblings = childrenByPpid.get(ppid);
		if (siblings) siblings.push(pid);
		else childrenByPpid.set(ppid, [pid]);
	}

	for (const rootPid of rootPids) {
		if (!alivePids.has(rootPid)) continue;
		const pids: number[] = [];
		const seen = new Set<number>();
		const stack = [rootPid];
		while (stack.length > 0) {
			const pid = stack.pop();
			if (pid === undefined || seen.has(pid)) continue;
			seen.add(pid);
			pids.push(pid);
			const children = childrenByPpid.get(pid);
			if (children) stack.push(...children);
		}
		trees.set(rootPid, pids);
	}

	return trees;
}

/**
 * Convenience wrapper: one table read, then trees for the given roots.
 */
export async function getProcessTreesForPids(
	rootPids: number[],
): Promise<Map<number, number[]>> {
	if (rootPids.length === 0) return new Map();
	return buildProcessTrees(await readProcessTable(), rootPids);
}

/**
 * Get listening TCP ports for a set of PIDs
 * Cross-platform implementation using lsof (macOS/Linux) or netstat (Windows)
 */
export async function getListeningPortsForPids(
	pids: number[],
	signal?: AbortSignal,
): Promise<PortInfo[]> {
	if (pids.length === 0) return [];

	const platform = os.platform();

	if (platform === "linux") {
		return getListeningPortsLinuxProcfs(pids, signal);
	}
	if (platform === "darwin") {
		return getListeningPortsLsof(pids, signal);
	}
	if (platform === "win32") {
		return getListeningPortsWindows(pids, signal);
	}

	return [];
}

export function getSystemListeningPorts(
	signal?: AbortSignal,
): Promise<SystemPortInfo[] | null> {
	if (os.platform() !== "darwin") return Promise.resolve(null);
	return getListeningPortsLsof(null, signal);
}

async function getListeningPortsLsof(
	pids: number[] | null,
	signal?: AbortSignal,
): Promise<SystemPortInfo[]> {
	try {
		const pidSet = pids ? new Set(pids) : null;
		// -a: AND the selectors — without it lsof ORs -p with -iTCP and
		//     walks every process on the machine, only to be filtered below
		// -p: filter by PIDs
		// -iTCP: only TCP connections
		// -sTCP:LISTEN: only listening sockets
		// -P: don't convert port numbers to names
		// -n: don't resolve hostnames
		const output = await runTolerant(
			lsofCommand(),
			[
				...(pids ? ["-a", "-p", pids.join(",")] : []),
				"-iTCP",
				"-sTCP:LISTEN",
				"-P",
				"-n",
				"+c",
				"0",
			],
			{
				maxBuffer: 10 * 1024 * 1024,
				timeout: EXEC_TIMEOUT_MS,
				signal,
				allowPartialOutput: pids !== null,
			},
		);

		return parseLsofOutput(output, pidSet, pids === null);
	} catch (error) {
		if (pids) return [];
		signal?.throwIfAborted();
		const failure = error as NodeJS.ErrnoException & {
			signal?: string;
			killed?: boolean;
		};
		throw new Error("Could not inspect listening TCP sockets", {
			cause: {
				code: failure?.code,
				signal: failure?.signal,
				killed: failure?.killed,
			},
		});
	}
}

export function parseLsofOutput(
	output: string,
	pidSet: Set<number> | null = null,
	includeSocketIds = false,
): SystemPortInfo[] {
	if (!output.trim()) return [];

	const ports: SystemPortInfo[] = [];
	const lines = output.trim().split("\n").slice(1);

	for (const line of lines) {
		if (!line.trim()) continue;

		// Format: COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME
		// Example: node 12345 user 23u IPv4 0x1234 0t0 TCP *:3000 (LISTEN)
		const columns = line.split(/\s+/);
		const processName = columns[0];
		const pidStr = columns[1];
		const addressFamily = columns[4];
		const device = columns[5];
		const name = columns[columns.lastIndexOf("(LISTEN)") - 1];
		if (
			columns.length < 10 ||
			processName === undefined ||
			pidStr === undefined ||
			name === undefined
		) {
			continue;
		}

		const pid = Number.parseInt(pidStr, 10);

		// Defense in depth: -a should guarantee only requested PIDs appear,
		// but a stray line must never attribute another process's port to a session
		if (pidSet && !pidSet.has(pid)) continue;

		// Parse address:port from NAME column
		// Formats: *:3000, 127.0.0.1:3000, [::1]:3000, [::]:3000
		const match = name.match(/^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/);
		if (!match) continue;

		// match[3] is the mandatory port group; one of match[1]/[2] is the host.
		const portStr = match[3];
		if (portStr === undefined) continue;
		const address = match[1] || match[2] || "*";
		const port = Number.parseInt(portStr, 10);

		if (port < 1 || port > 65535) continue;

		ports.push({
			port,
			pid,
			address:
				address === "*"
					? addressFamily === "IPv6"
						? "::"
						: "0.0.0.0"
					: address,
			processName: processName.replace(/(?:\\x[0-9a-fA-F]{2})+/g, (escaped) =>
				Buffer.from(escaped.replaceAll("\\x", ""), "hex").toString(),
			),
			...(includeSocketIds &&
			device &&
			/^0x[0-9a-f]*[1-9a-f][0-9a-f]*$/i.test(device)
				? { socketId: device }
				: {}),
		});
	}

	return ports;
}

/**
 * Windows implementation using netstat
 */
async function getListeningPortsWindows(
	pids: number[],
	signal?: AbortSignal,
): Promise<PortInfo[]> {
	try {
		const { stdout: output } = await execFileAsync("netstat", ["-ano"], {
			maxBuffer: 10 * 1024 * 1024,
			timeout: EXEC_TIMEOUT_MS,
			signal,
		});

		const pidSet = new Set(pids);
		const ports: PortInfo[] = [];
		const processNames = new Map<number, string>();

		// Collect unique PIDs that we need to look up names for
		const pidsToLookup: number[] = [];

		for (const line of output.split("\n")) {
			if (!line.includes("LISTENING")) continue;

			// Format: TCP 0.0.0.0:3000 0.0.0.0:0 LISTENING 12345
			const columns = line.trim().split(/\s+/);
			const pidStr = columns[columns.length - 1];
			if (columns.length < 5 || pidStr === undefined) continue;

			const pid = Number.parseInt(pidStr, 10);
			if (!pidSet.has(pid)) continue;

			if (!processNames.has(pid) && !pidsToLookup.includes(pid)) {
				pidsToLookup.push(pid);
			}
		}

		// Fetch process names in parallel
		const nameResults = await Promise.all(
			pidsToLookup.map(async (pid) => ({
				pid,
				name: await getProcessNameWindows(pid, signal),
			})),
		);
		for (const { pid, name } of nameResults) {
			processNames.set(pid, name);
		}

		// Now build the ports array
		for (const line of output.split("\n")) {
			if (!line.includes("LISTENING")) continue;

			const columns = line.trim().split(/\s+/);
			const pidStr = columns[columns.length - 1];
			const localAddr = columns[1];
			if (columns.length < 5 || pidStr === undefined || localAddr === undefined)
				continue;

			const pid = Number.parseInt(pidStr, 10);
			if (!pidSet.has(pid)) continue;

			// Parse address:port - handles both IPv4 and IPv6
			// IPv4: 0.0.0.0:3000, IPv6: [::]:3000
			const match = localAddr.match(/^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/);
			if (!match) continue;

			const portStr = match[3];
			if (portStr === undefined) continue;
			const address = match[1] || match[2] || "0.0.0.0";
			const port = Number.parseInt(portStr, 10);

			if (port < 1 || port > 65535) continue;

			ports.push({
				port,
				pid,
				address,
				processName: processNames.get(pid) || "unknown",
			});
		}

		return ports;
	} catch {
		return [];
	}
}

/**
 * Get process name for a PID on Windows
 */
async function getProcessNameWindows(
	pid: number,
	signal?: AbortSignal,
): Promise<string> {
	try {
		const { stdout: output } = await execFileAsync(
			"wmic",
			["process", "where", `processid=${pid}`, "get", "name"],
			{ timeout: EXEC_TIMEOUT_MS, signal },
		);
		const lines = output.trim().split("\n");
		const secondLine = lines[1];
		if (secondLine) {
			const name = secondLine.trim();
			return name.replace(/\.exe$/i, "") || "unknown";
		}
	} catch {
		// wmic is deprecated, try PowerShell as fallback
		try {
			const { stdout: output } = await execFileAsync(
				"powershell",
				["-Command", `(Get-Process -Id ${pid}).ProcessName`],
				{ timeout: EXEC_TIMEOUT_MS, signal },
			);
			return output.trim() || "unknown";
		} catch {}
	}
	return "unknown";
}
