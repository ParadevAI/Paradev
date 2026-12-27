import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
} from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LaunchCommand } from "./terminal-env";
import type { DetectedPort } from "./types";

// mock.module leaks across test files in the same bun process — hold the real
// module and restore it after this file so scanner.test.ts tests the real one.
const realScanner = { ...(await import("./scanner.ts")) };
const realTerminalEnv = { ...(await import("./terminal-env.ts")) };
afterAll(() => {
	mock.module("./scanner", () => realScanner);
	mock.module("./terminal-env", () => realTerminalEnv);
});

/**
 * Regression tests for #3372 ("excessive lsof spawning").
 *
 * Three behaviors the fix guarantees:
 *   1. No scans run when there are no registered sessions (lifecycle).
 *   2. At most one scan is in flight at any moment, even under a flood of
 *      hint-matching output (concurrency / coalescing).
 *   3. stopPeriodicScan aborts any in-flight child so it cannot outlive us
 *      (no orphan lsof).
 *
 * The hint regexes that previously matched routine log noise ("port 22",
 * trailing ":12345") must no longer trigger scans; the three "listening on …"
 * patterns still must.
 */

interface ScannerSpy {
	getProcessTrees: number;
	lastTreeRootPids: number[];
	lastListeningPids: number[];
	envReads: number;
	lastEnvReadPids: number[];
	getListeningPortsForPids: number;
	inFlight: number;
	maxInFlight: number;
	lastSignal: AbortSignal | undefined;
	aborted: number;
}

interface MockPortInfo {
	port: number;
	pid: number;
	address: string;
	processName: string;
}

const spy: ScannerSpy = {
	getProcessTrees: 0,
	lastTreeRootPids: [],
	lastListeningPids: [],
	envReads: 0,
	lastEnvReadPids: [],
	getListeningPortsForPids: 0,
	inFlight: 0,
	maxInFlight: 0,
	lastSignal: undefined,
	aborted: 0,
};

let lsofDelayMs = 0;
let listeningPorts: MockPortInfo[] = [];
let systemListeningPorts: MockPortInfo[] | null = null;
let systemScanError: Error | null = null;
/** When set, the table-read mock blocks until the test resolves this promise. */
let treeGate: Promise<void> | null = null;
let envGate: Promise<void> | null = null;
let envError: Error | null = null;
/**
 * Process table seen by the detached-process pass. Session trees are mocked
 * separately (root → [root, root+1]), so this only needs the extra rows a
 * test cares about.
 */
let processTable: { pid: number; ppid: number }[] = [];
/** pid → terminal id the mocked environment reader reports. */
let terminalIdEnv = new Map<number, string | null>();
let launchIds = new Map<number, string>();
let args = new Map<number, LaunchCommand>();
let tokens = new Map<number, string>();
let onLaunchRead: (() => void) | undefined;
let inspected: number[] = [];
let useProcessTableTrees = false;
let agentEnvError = false;

mock.module("./scanner", () => ({
	getSystemListeningPorts: async () => {
		if (systemScanError) throw systemScanError;
		return systemListeningPorts;
	},
	readProcessTable: async () => {
		spy.getProcessTrees++;
		if (treeGate) await treeGate;
		return processTable;
	},
	buildProcessTrees: (
		_table: { pid: number; ppid: number }[],
		rootPids: number[],
	) => {
		if (useProcessTableTrees)
			return realScanner.buildProcessTrees(_table, rootPids);
		spy.lastTreeRootPids = rootPids;
		return new Map(rootPids.map((pid) => [pid, [pid, pid + 1]]));
	},
	getListeningPortsForPids: async (pids: number[], signal?: AbortSignal) => {
		spy.getListeningPortsForPids++;
		spy.lastListeningPids = pids;
		spy.inFlight++;
		spy.maxInFlight = Math.max(spy.maxInFlight, spy.inFlight);
		spy.lastSignal = signal;
		try {
			if (lsofDelayMs > 0) {
				// Match production: getListeningPortsLsof catches all errors and
				// returns []. If we get aborted we just resolve with [] early.
				await new Promise<void>((resolve) => {
					const timer = setTimeout(resolve, lsofDelayMs);
					signal?.addEventListener("abort", () => {
						clearTimeout(timer);
						spy.aborted++;
						resolve();
					});
				});
			}
			return listeningPorts;
		} finally {
			spy.inFlight--;
		}
	},
}));

mock.module("./terminal-env", () => ({
	readArguments: async () => args,
	readStartTokens: async () => tokens,
	readLaunchIds: async (pids: number[]) => {
		if (agentEnvError) throw new Error("inspection failed");
		inspected = pids;
		onLaunchRead?.();
		return new Map(pids.map((pid) => [pid, launchIds.get(pid) ?? null]));
	},
	readTerminalIdsFromEnv: async (pids: number[]) => {
		spy.envReads++;
		spy.lastEnvReadPids = pids;
		if (envGate) await envGate;
		if (envError) throw envError;
		return new Map(pids.map((pid) => [pid, terminalIdEnv.get(pid) ?? null]));
	},
}));

const { PortManager, IDLE_AFTER_MS, IDLE_SCAN_INTERVAL_MS } = await import(
	"./port-manager"
);

const HINT_DEBOUNCE_MS = 500;
const PAST_DEBOUNCE_MS = HINT_DEBOUNCE_MS + 50;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const noopKill = async () => ({ success: true });

let manager: InstanceType<typeof PortManager>;

const pmInternals = () =>
	manager as unknown as {
		scanInterval: ReturnType<typeof setInterval> | null;
		sessions: Map<
			string,
			{
				workspaceId: string;
				pid: number | null;
				lastActivityAt: number;
				lastScannedAt: number;
			}
		>;
		scanAllSessions: (force?: boolean) => Promise<void>;
	};

function resetSpy(): void {
	spy.getProcessTrees = 0;
	spy.lastTreeRootPids = [];
	spy.lastListeningPids = [];
	spy.envReads = 0;
	spy.lastEnvReadPids = [];
	spy.getListeningPortsForPids = 0;
	processTable = [];
	terminalIdEnv = new Map();
	launchIds = new Map();
	args = new Map();
	tokens = new Map();
	onLaunchRead = undefined;
	inspected = [];
	useProcessTableTrees = false;
	agentEnvError = false;
	spy.inFlight = 0;
	spy.maxInFlight = 0;
	spy.lastSignal = undefined;
	spy.aborted = 0;
	lsofDelayMs = 0;
	listeningPorts = [];
	systemListeningPorts = null;
	systemScanError = null;
	treeGate = null;
	envGate = null;
	envError = null;
}

beforeEach(() => {
	resetSpy();
	manager = new PortManager({ killFn: noopKill });
});

afterEach(() => {
	manager.stopPeriodicScan();
});

describe("PortManager — #3372 lifecycle (interval runs only with sessions)", () => {
	it("forceScan is a no-op when no sessions are registered", async () => {
		await manager.forceScan();
		expect(spy.getProcessTrees).toBe(0);
		expect(spy.getListeningPortsForPids).toBe(0);
	});

	it("first registered session starts the interval; last unregister stops it", () => {
		expect(pmInternals().scanInterval).toBeNull();

		manager.upsertSession("p1", "ws1", 1000);
		expect(pmInternals().scanInterval).not.toBeNull();

		manager.unregisterSession("p1");
		expect(pmInternals().scanInterval).toBeNull();
	});

	it("sessions with pid=null still control the interval", () => {
		manager.upsertSession("pd1", "ws1", null);
		expect(pmInternals().scanInterval).not.toBeNull();

		manager.unregisterSession("pd1");
		expect(pmInternals().scanInterval).toBeNull();
	});

	it("multiple sessions: interval stops only when all are gone", () => {
		manager.upsertSession("p1", "ws1", 1000);
		manager.upsertSession("pd1", "ws2", 2000);

		manager.unregisterSession("p1");
		expect(pmInternals().scanInterval).not.toBeNull();

		manager.unregisterSession("pd1");
		expect(pmInternals().scanInterval).toBeNull();
	});

	it("re-registering after idle restarts the interval", () => {
		manager.upsertSession("p1", "ws1", 1000);
		manager.unregisterSession("p1");
		expect(pmInternals().scanInterval).toBeNull();

		manager.upsertSession("p2", "ws1", 1001);
		expect(pmInternals().scanInterval).not.toBeNull();
	});

	it("session with pid=null is skipped during PID collection", async () => {
		manager.upsertSession("p1", "ws1", null);
		await manager.forceScan();
		// No PID → no process-tree walk and no lsof batch.
		expect(spy.getProcessTrees).toBe(0);
		expect(spy.getListeningPortsForPids).toBe(0);
	});
});

describe("PortManager — #3372 concurrency (at most one lsof in flight)", () => {
	it("bulk scan batches every session into one tree read and one lsof call", async () => {
		for (let i = 0; i < 10; i++) {
			manager.upsertSession(`p${i}`, `ws${i}`, 1000 + i);
		}
		await manager.forceScan();

		// One system-wide process-table read covers all sessions — a
		// per-session pidtree call spawned a full `ps` each.
		expect(spy.getProcessTrees).toBe(1);
		expect(spy.lastTreeRootPids).toHaveLength(10);
		expect(spy.getListeningPortsForPids).toBe(1);
		expect(spy.maxInFlight).toBe(1);
	});

	it("a flood of hints coalesces into one follow-up, never concurrent", async () => {
		lsofDelayMs = 30;
		manager.upsertSession("p1", "ws1", 1000);

		const firstScan = manager.forceScan();

		// 100 hints while the first scan is running — all on the hot path.
		for (let i = 0; i < 100; i++) {
			manager.checkOutputForHint("p1", "listening on port 3000\n");
		}

		await firstScan;
		await sleep(PAST_DEBOUNCE_MS); // let the single debounced follow-up run

		expect(spy.maxInFlight).toBe(1);
		// Exact — one initial scan + one coalesced follow-up, never more, never fewer.
		expect(spy.getListeningPortsForPids).toBe(2);
	});
});

describe("PortManager — port identity updates", () => {
	it("keeps common development service ports", async () => {
		manager.upsertSession("p1", "ws1", 1000);

		listeningPorts = [
			{ port: 5432, pid: 1000, address: "127.0.0.1", processName: "postgres" },
			{ port: 6379, pid: 1001, address: "127.0.0.1", processName: "redis" },
		];
		await manager.forceScan();

		expect(
			manager
				.getAllPorts()
				.map((port) => port.port)
				.sort(),
		).toEqual([5432, 6379]);
	});

	it("emits an update when an existing port rebinds to a new address", async () => {
		const added: DetectedPort[] = [];
		const removed: DetectedPort[] = [];
		manager.on("port:add", (port: DetectedPort) => added.push(port));
		manager.on("port:remove", (port: DetectedPort) => removed.push(port));

		manager.upsertSession("p1", "ws1", 1000);

		listeningPorts = [
			{ port: 3000, pid: 1000, address: "0.0.0.0", processName: "node" },
		];
		await manager.forceScan();

		listeningPorts = [
			{ port: 3000, pid: 1000, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();

		const [port] = manager.getAllPorts();
		expect(port?.address).toBe("127.0.0.1");
		expect(added.map((event) => event.address)).toEqual([
			"0.0.0.0",
			"127.0.0.1",
		]);
		expect(removed.map((event) => event.address)).toEqual(["0.0.0.0"]);
	});

	it("dedupes dual-address listeners for the same terminal port", async () => {
		const added: DetectedPort[] = [];
		const removed: DetectedPort[] = [];
		manager.on("port:add", (port: DetectedPort) => added.push(port));
		manager.on("port:remove", (port: DetectedPort) => removed.push(port));

		manager.upsertSession("p1", "ws1", 1000);

		listeningPorts = [
			{ port: 3000, pid: 1000, address: "::1", processName: "node" },
			{ port: 3000, pid: 1000, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();

		expect(manager.getAllPorts()).toHaveLength(1);
		expect(manager.getAllPorts()[0]?.address).toBe("127.0.0.1");
		expect(added).toHaveLength(1);
		expect(removed).toHaveLength(0);

		listeningPorts = [
			{ port: 3000, pid: 1000, address: "127.0.0.1", processName: "node" },
			{ port: 3000, pid: 1000, address: "::1", processName: "node" },
		];
		await manager.forceScan();

		expect(manager.getAllPorts()).toHaveLength(1);
		expect(manager.getAllPorts()[0]?.address).toBe("127.0.0.1");
		expect(added).toHaveLength(1);
		expect(removed).toHaveLength(0);
	});

	it("ranks expanded IPv6 loopback the same as ::1 when deduping", async () => {
		manager.upsertSession("p1", "ws1", 1000);

		listeningPorts = [
			{
				port: 3000,
				pid: 1000,
				address: "0:0:0:0:0:0:0:1",
				processName: "node",
			},
			{ port: 3000, pid: 1000, address: "0.0.0.0", processName: "node" },
		];
		await manager.forceScan();

		expect(manager.getAllPorts()).toHaveLength(1);
		expect(manager.getAllPorts()[0]?.address).toBe("0.0.0.0");
	});
});

describe("PortManager — killPort", () => {
	it("kills a tracked port and reports success", async () => {
		const killed: number[] = [];
		const killManager = new PortManager({
			killFn: async ({ pid }) => {
				killed.push(pid);
				return { success: true };
			},
		});

		killManager.upsertSession("p1", "ws1", 1000);
		processTable = [
			{ pid: 1000, ppid: 500 },
			{ pid: 1001, ppid: 1000 },
		];
		listeningPorts = [
			{ port: 3000, pid: 1001, address: "127.0.0.1", processName: "node" },
		];
		await killManager.forceScan();

		const result = await killManager.killPort({
			terminalId: "p1",
			workspaceId: "ws1",
			port: 3000,
		});

		expect(result.success).toBe(true);
		expect(killed).toEqual([1001]);
		killManager.stopPeriodicScan();
	});

	it("reports success when the port is no longer tracked (already closed)", async () => {
		// Regression: closing several ports at once kills a shared process tree, and
		// a scan removes the now-dead sibling ports before their own kill calls run.
		// A port that is no longer tracked is already closed, so killPort must report
		// success rather than the spurious "Failed to close N port(s)" toast.
		const result = await manager.killPort({
			terminalId: "p1",
			workspaceId: "ws1",
			port: 3000,
		});

		expect(result.success).toBe(true);
		expect(result.error).toBeUndefined();
	});

	it("refuses to kill the terminal's own shell process", async () => {
		manager.upsertSession("p1", "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 1000, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();

		const result = await manager.killPort({
			terminalId: "p1",
			workspaceId: "ws1",
			port: 3000,
		});

		expect(result.success).toBe(false);
		expect(result.error).toBe("Cannot kill the terminal shell process");
	});

	it("rejects a kill whose workspace does not match the tracked port", async () => {
		manager.upsertSession("p1", "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 1001, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();

		const result = await manager.killPort({
			terminalId: "p1",
			workspaceId: "wrong-ws",
			port: 3000,
		});

		expect(result.success).toBe(false);
		expect(result.error).toBe(
			"Port does not belong to the requested workspace",
		);
	});
});

describe("PortManager — #3372 hint regex narrowing", () => {
	beforeEach(() => {
		manager.upsertSession("p1", "ws1", 1000);
		resetSpy();
	});

	it("does NOT scan on a bare 'port 22' (old loose pattern)", async () => {
		manager.checkOutputForHint("p1", "connection reached port 22\n");
		await sleep(PAST_DEBOUNCE_MS);
		expect(spy.getListeningPortsForPids).toBe(0);
	});

	it("does NOT scan on a trailing ':12345' (old loose pattern)", async () => {
		manager.checkOutputForHint("p1", "commit abc123def:12345\n");
		await sleep(PAST_DEBOUNCE_MS);
		expect(spy.getListeningPortsForPids).toBe(0);
	});

	it("DOES scan on 'listening on port 3000'", async () => {
		manager.checkOutputForHint("p1", "listening on port 3000\n");
		await sleep(PAST_DEBOUNCE_MS);
		expect(spy.getListeningPortsForPids).toBe(1);
	});

	it("DOES scan on 'server running at http://localhost:3000'", async () => {
		manager.checkOutputForHint(
			"p1",
			"server running at http://localhost:3000\n",
		);
		await sleep(PAST_DEBOUNCE_MS);
		expect(spy.getListeningPortsForPids).toBe(1);
	});

	it("DOES scan on 'ready on http://localhost:5173' (Vite-style)", async () => {
		manager.checkOutputForHint("p1", "ready on http://localhost:5173\n");
		await sleep(PAST_DEBOUNCE_MS);
		expect(spy.getListeningPortsForPids).toBe(1);
	});

	it("DOES scan on Vite's 'Local:  http://localhost:5173/' banner", async () => {
		manager.checkOutputForHint("p1", "  ➜  Local:   http://localhost:5173/\n");
		await sleep(PAST_DEBOUNCE_MS);
		expect(spy.getListeningPortsForPids).toBe(1);
	});

	it("DOES scan on Django's 'Starting development server at http://...'", async () => {
		manager.checkOutputForHint(
			"p1",
			"Starting development server at http://127.0.0.1:8000/\n",
		);
		await sleep(PAST_DEBOUNCE_MS);
		expect(spy.getListeningPortsForPids).toBe(1);
	});
});

describe("PortManager — #3372 teardown (no orphan children)", () => {
	it("stopPeriodicScan aborts any in-flight lsof", async () => {
		lsofDelayMs = 200;
		manager.upsertSession("p1", "ws1", 1000);

		const scanPromise = manager.forceScan();
		// Wait for the lsof stub to start.
		await sleep(10);
		expect(spy.inFlight).toBe(1);

		manager.stopPeriodicScan();

		// The promise resolves (port-scanner swallows its own errors).
		await scanPromise;

		expect(spy.aborted).toBeGreaterThanOrEqual(1);
		expect(spy.inFlight).toBe(0);
	});

	it("in-flight lsof receives the AbortSignal from the manager", async () => {
		lsofDelayMs = 50;
		manager.upsertSession("p1", "ws1", 1000);

		const scanPromise = manager.forceScan();
		await sleep(10);

		expect(spy.lastSignal).toBeDefined();
		expect(spy.lastSignal?.aborted).toBe(false);

		await scanPromise;
	});

	it("hint timer that fires after stopPeriodicScan does not crash on missing scanAbort", async () => {
		// Regression: ensureScanAbort() lazy-allocates so a leftover hintScanTimeout
		// firing after an idle stop can still run a scan with a fresh AbortSignal,
		// rather than passing `undefined` and losing abortability.
		manager.upsertSession("p1", "ws1", 1000);

		manager.checkOutputForHint("p1", "listening on port 3000\n");
		// Unregister immediately — this triggers stopPeriodicScanIfNoSessions
		// which clears the hint timer. If any code path regresses and the timer
		// survives past abort-nulling, ensureScanAbort must still produce a
		// valid signal rather than throwing.
		manager.unregisterSession("p1");

		// Re-register and force a scan; must complete without error.
		manager.upsertSession("p2", "ws2", 2000);
		await manager.forceScan();
		expect(spy.getListeningPortsForPids).toBeGreaterThanOrEqual(1);
	});
});

describe("PortManager — idle decay (sessions without output scan rarely)", () => {
	const scan = () => pmInternals().scanAllSessions();
	const session = (terminalId: string) => {
		const entry = pmInternals().sessions.get(terminalId);
		if (!entry) throw new Error(`session ${terminalId} not registered`);
		return entry;
	};

	it("a freshly registered session is scanned on periodic ticks", async () => {
		manager.upsertSession("p1", "ws1", 1000);
		await scan();
		expect(spy.getProcessTrees).toBe(1);
	});

	it("an idle session is skipped until the slow cadence elapses", async () => {
		manager.upsertSession("p1", "ws1", 1000);
		const entry = session("p1");
		entry.lastActivityAt = Date.now() - IDLE_AFTER_MS - 1;
		entry.lastScannedAt = Date.now();

		await scan();
		expect(spy.getProcessTrees).toBe(0);
		expect(spy.getListeningPortsForPids).toBe(0);

		entry.lastScannedAt = Date.now() - IDLE_SCAN_INTERVAL_MS - 1;
		await scan();
		expect(spy.getProcessTrees).toBe(1);
	});

	it("any PTY output puts a session back on the fast cadence", async () => {
		manager.upsertSession("p1", "ws1", 1000);
		const entry = session("p1");
		entry.lastActivityAt = Date.now() - IDLE_AFTER_MS - 1;
		entry.lastScannedAt = Date.now();

		// Plain output — not a port hint — still counts as activity.
		manager.checkOutputForHint("p1", "make: nothing to be done\n");
		await scan();
		expect(spy.getProcessTrees).toBe(1);
	});

	it("re-upserting the same pid does not reset the idle clock", async () => {
		manager.upsertSession("p1", "ws1", 1000);
		const entry = session("p1");
		entry.lastActivityAt = Date.now() - IDLE_AFTER_MS - 1;
		entry.lastScannedAt = Date.now();

		// The reaper's periodic port-scan sync re-registers unattached
		// sessions every pass; that must not count as activity.
		manager.upsertSession("p1", "ws1", 1000);
		await scan();
		expect(spy.getProcessTrees).toBe(0);

		// A new shell pid is a fresh session and is active again.
		manager.upsertSession("p1", "ws1", 2000);
		await scan();
		expect(spy.getProcessTrees).toBe(1);
	});

	it("only due sessions are included in the batch", async () => {
		manager.upsertSession("active", "ws1", 1000);
		manager.upsertSession("idle", "ws1", 2000);
		const entry = session("idle");
		entry.lastActivityAt = Date.now() - IDLE_AFTER_MS - 1;
		entry.lastScannedAt = Date.now();

		await scan();
		expect(spy.lastTreeRootPids).toEqual([1000]);
	});

	it("a skipped idle session keeps its previously detected ports", async () => {
		manager.upsertSession("p1", "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 1001, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();
		expect(manager.getAllPorts()).toHaveLength(1);

		const entry = session("p1");
		entry.lastActivityAt = Date.now() - IDLE_AFTER_MS - 1;
		entry.lastScannedAt = Date.now();

		// The server "dies" while the session is skipped — its port must
		// survive untouched until the session's own next scan.
		listeningPorts = [];
		await scan();
		expect(manager.getAllPorts()).toHaveLength(1);

		await manager.forceScan();
		expect(manager.getAllPorts()).toHaveLength(0);
	});

	it("forceScan includes idle sessions regardless of cadence", async () => {
		manager.upsertSession("p1", "ws1", 1000);
		const entry = session("p1");
		entry.lastActivityAt = Date.now() - IDLE_AFTER_MS - 1;
		entry.lastScannedAt = Date.now();

		await manager.forceScan();
		expect(spy.getProcessTrees).toBe(1);
	});

	it("forceScan arriving mid-scan keeps its bypass in the coalesced follow-up", async () => {
		manager.upsertSession("active", "ws1", 1000);
		manager.upsertSession("idle", "ws1", 2000);
		const entry = session("idle");
		entry.lastActivityAt = Date.now() - IDLE_AFTER_MS - 1;
		entry.lastScannedAt = Date.now();

		// scanAllSessions marks itself in-flight synchronously, so with no await
		// in between the force scan is guaranteed to coalesce — and the follow-up
		// is awaited inside the periodic promise, so no timers are needed.
		const periodic = scan();
		await manager.forceScan();
		await periodic;

		// The follow-up must run forced: the idle session's pid is included.
		expect(spy.lastTreeRootPids).toContain(2000);
	});

	it("discards results for a session whose pid changed during the table read", async () => {
		let release!: () => void;
		treeGate = new Promise((resolve) => {
			release = resolve;
		});
		manager.upsertSession("p1", "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 1000, address: "127.0.0.1", processName: "node" },
		];

		const scanPromise = scan();
		// The shell is replaced (new pid) while the table read is blocked — the
		// stale tree for pid 1000 must not be attributed to the new session.
		manager.upsertSession("p1", "ws1", 9999);
		release();
		await scanPromise;

		expect(manager.getAllPorts()).toHaveLength(0);
		expect(session("p1").lastScannedAt).toBe(0);
	});
});

describe("PortManager — detached servers (agent background processes)", () => {
	const TERMINAL = "term-a";

	/**
	 * Shell 1000 → tree [1000, 1001]. An agent's background `bun dev` (5000)
	 * was setsid'd and reparented to PID 1 once its wrapper shell exited; the
	 * actual listener (5001) is its child and, having set a process title, has
	 * an unreadable environment on macOS.
	 */
	function detachedServerTable(): void {
		processTable = [
			{ pid: 1000, ppid: 500 },
			{ pid: 1001, ppid: 1000 },
			{ pid: 5000, ppid: 1 },
			{ pid: 5001, ppid: 5000 },
			{ pid: 7000, ppid: 1 },
		];
		terminalIdEnv = new Map([
			[5000, TERMINAL],
			[5001, null],
			[7000, "some-other-terminal"],
		]);
	}

	it("reads environments only for detached listeners and their ancestors", async () => {
		detachedServerTable();
		manager.upsertSession(TERMINAL, "ws1", 1000);
		systemListeningPorts = [
			{ port: 3000, pid: 1001, address: "127.0.0.1", processName: "node" },
			{ port: 3001, pid: 5001, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();

		expect(spy.lastEnvReadPids).toEqual([5001, 5000]);
		expect(spy.getListeningPortsForPids).toBe(0);
		expect(
			manager
				.getAllPorts()
				.map(({ port }) => port)
				.sort(),
		).toEqual([3000, 3001]);
	});

	it("keeps ports on a failed listener snapshot and clears them on a successful empty scan", async () => {
		detachedServerTable();
		manager.upsertSession(TERMINAL, "ws1", 1000);
		systemListeningPorts = [
			{ port: 3001, pid: 5001, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();

		systemScanError = new Error("listener scan failed");
		await expect(manager.forceScan()).rejects.toThrow("listener scan failed");
		expect(manager.getAllPorts().map(({ port }) => port)).toEqual([3001]);

		systemScanError = null;
		systemListeningPorts = [];
		await manager.forceScan();
		expect(manager.getAllPorts()).toEqual([]);
	});

	it("treats a sibling port as already closed when an earlier kill stopped the shared process", async () => {
		detachedServerTable();
		const killed: number[] = [];
		manager = new PortManager({
			killFn: async ({ pid }) => {
				killed.push(pid);
				processTable = processTable.filter((row) => row.pid !== pid);
				listeningPorts = [];
				return { success: true };
			},
		});
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [3000, 3001].map((port) => ({
			port,
			pid: 5000,
			address: "127.0.0.1",
			processName: "node",
		}));
		await manager.forceScan();
		for (const port of [3000, 3001]) {
			expect(
				(
					await manager.killPort({
						terminalId: TERMINAL,
						workspaceId: "ws1",
						port,
					})
				).success,
			).toBe(true);
		}
		expect(killed).toEqual([5000]);
	});

	it("does not kill a detached PID whose owner changed since the last scan", async () => {
		detachedServerTable();
		const killed: number[] = [];
		manager = new PortManager({
			killFn: async ({ pid }) => {
				killed.push(pid);
				return { success: true };
			},
		});
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 5000, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();
		terminalIdEnv.set(5000, "some-other-terminal");
		// Deliberately do not rescan before clicking the stale control.
		expect(
			(
				await manager.killPort({
					terminalId: TERMINAL,
					workspaceId: "ws1",
					port: 3000,
				})
			).success,
		).toBe(false);
		expect(killed).toEqual([]);
	});

	it("does not kill a PID that stopped listening, even if ownership still matches", async () => {
		detachedServerTable();
		const killed: number[] = [];
		manager = new PortManager({
			killFn: async ({ pid }) => {
				killed.push(pid);
				return { success: true };
			},
		});
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 5000, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();
		listeningPorts = [];
		expect(
			(
				await manager.killPort({
					terminalId: TERMINAL,
					workspaceId: "ws1",
					port: 3000,
				})
			).success,
		).toBe(false);
		expect(killed).toEqual([]);
	});

	it("does not authorize a kill when environment inspection fails", async () => {
		detachedServerTable();
		const killed: number[] = [];
		manager = new PortManager({
			killFn: async ({ pid }) => {
				killed.push(pid);
				return { success: true };
			},
		});
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 5000, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();
		envError = new Error("ps timed out");
		expect(
			(
				await manager.killPort({
					terminalId: TERMINAL,
					workspaceId: "ws1",
					port: 3000,
				})
			).success,
		).toBe(false);
		expect(killed).toEqual([]);
	});

	it("preserves ports and retries after a failed environment snapshot", async () => {
		detachedServerTable();
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 5000, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();
		const session = pmInternals().sessions.get(TERMINAL);
		if (!session) throw new Error("missing session");
		session.lastScannedAt = 1;
		envError = new Error("ps timed out");
		await expect(manager.forceScan()).rejects.toThrow("ps timed out");
		expect(manager.getAllPorts()).toHaveLength(1);
		expect(session.lastScannedAt).toBe(1);
		envError = null;
		await manager.forceScan();
		expect(manager.getAllPorts()).toHaveLength(1);
		expect(session.lastScannedAt).toBeGreaterThan(1);
	});

	it("discards results when a terminal is replaced during environment inspection", async () => {
		detachedServerTable();
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 5000, address: "127.0.0.1", processName: "node" },
		];
		let release!: () => void;
		envGate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const scanning = manager.forceScan();
		await sleep(0);
		expect(spy.envReads).toBe(1);
		manager.upsertSession(TERMINAL, "ws1", 2000);
		release();
		await scanning;
		expect(manager.getAllPorts()).toHaveLength(0);
		expect(pmInternals().sessions.get(TERMINAL)?.lastScannedAt).toBe(0);
	});

	it("does not kill if the terminal is replaced while validating the request", async () => {
		detachedServerTable();
		const killed: number[] = [];
		manager = new PortManager({
			killFn: async ({ pid }) => {
				killed.push(pid);
				return { success: true };
			},
		});
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 5000, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();
		let release!: () => void;
		envGate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const killing = manager.killPort({
			terminalId: TERMINAL,
			workspaceId: "ws1",
			port: 3000,
		});
		await sleep(0);
		manager.upsertSession(TERMINAL, "ws1", 2000);
		release();
		expect((await killing).success).toBe(false);
		expect(killed).toEqual([]);
	});

	it("attributes a reparented server to the terminal in its environment", async () => {
		detachedServerTable();
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 5001, address: "127.0.0.1", processName: "node" },
		];

		await manager.forceScan();

		// Tree pids are never read from the environment; everything else is.
		expect(spy.lastEnvReadPids).toEqual([5000, 5001, 7000]);
		expect(spy.lastListeningPids).toEqual([1000, 1001, 5000, 5001]);
		const ports = manager.getAllPorts();
		expect(ports).toHaveLength(1);
		expect(ports[0]).toMatchObject({
			port: 3000,
			pid: 5001,
			terminalId: TERMINAL,
			workspaceId: "ws1",
		});
	});

	it("ignores processes owned by a terminal that is not registered", async () => {
		detachedServerTable();
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 4000, pid: 7000, address: "127.0.0.1", processName: "node" },
		];

		await manager.forceScan();
		expect(spy.lastListeningPids).not.toContain(7000);
		expect(manager.getAllPorts()).toHaveLength(0);
	});

	it("does not attach detached pids to a session that is not due this scan", async () => {
		detachedServerTable();
		manager.upsertSession(TERMINAL, "ws1", 1000);
		const entry = pmInternals().sessions.get(TERMINAL);
		if (!entry) throw new Error("missing session");
		entry.lastActivityAt = Date.now() - IDLE_AFTER_MS - 1;
		entry.lastScannedAt = Date.now();

		await pmInternals().scanAllSessions();
		expect(spy.envReads).toBe(0);
		expect(spy.getListeningPortsForPids).toBe(0);
	});

	it("refreshes detached environments each scan, including newcomers", async () => {
		detachedServerTable();
		manager.upsertSession(TERMINAL, "ws1", 1000);

		await manager.forceScan();
		expect(spy.envReads).toBe(1);

		await manager.forceScan();
		expect(spy.envReads).toBe(2);

		processTable.push({ pid: 5002, ppid: 5000 });
		await manager.forceScan();
		expect(spy.envReads).toBe(3);
		expect(spy.lastEnvReadPids).toEqual([5000, 5001, 7000, 5002]);
		// The newcomer inherits its parent's terminal even with no env of its own.
		expect(spy.lastListeningPids).toContain(5002);
	});

	it("removes a reused PID from the old terminal's ports and kill controls", async () => {
		detachedServerTable();
		const killed: number[] = [];
		manager = new PortManager({
			killFn: async ({ pid }) => {
				killed.push(pid);
				return { success: true };
			},
		});
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 5000, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();
		expect(manager.getAllPorts()).toHaveLength(1);

		// A new listener reuses both PID and parent between process snapshots.
		terminalIdEnv.set(5000, null);
		await manager.forceScan();
		expect(manager.getAllPorts()).toHaveLength(0);
		expect(spy.lastListeningPids).not.toContain(5000);
		await manager.killPort({
			terminalId: TERMINAL,
			workspaceId: "ws1",
			port: 3000,
		});
		expect(killed).toEqual([]);
	});

	it("kills a detached server through the port's own pid", async () => {
		detachedServerTable();
		const killed: number[] = [];
		manager = new PortManager({
			killFn: async ({ pid }) => {
				killed.push(pid);
				return { success: true };
			},
		});
		manager.upsertSession(TERMINAL, "ws1", 1000);
		listeningPorts = [
			{ port: 3000, pid: 5001, address: "127.0.0.1", processName: "node" },
		];
		await manager.forceScan();

		const result = await manager.killPort({
			terminalId: TERMINAL,
			workspaceId: "ws1",
			port: 3000,
		});
		expect(result.success).toBe(true);
		expect(killed).toEqual([5001]);
	});
});

describe("PortManager — agent listeners", () => {
	let home: string | undefined;
	const killed: number[] = [];
	afterEach(() => {
		if (home) rmSync(home, { force: true, recursive: true });
		home = undefined;
	});
	const close = (port: number) =>
		manager.killPort({ terminalId: "p1", workspaceId: "ws1", port });
	const listed = () =>
		manager
			.getAllPorts()
			.map(({ port }) => port)
			.sort();
	beforeEach(() => {
		useProcessTableTrees = true;
		processTable = [1000, 1001, 1002, 1003, 1004].map((pid) => ({
			pid,
			ppid: pid - 1,
		}));
		listeningPorts = processTable.map(({ pid }) => ({
			port: pid + 2000,
			pid,
			address: "127.0.0.1",
			processName: "node",
		}));
		killed.length = 0;
		manager = new PortManager({
			getAppHomeDir: () => home,
			killFn: async ({ pid }) => {
				killed.push(pid);
				return { success: true };
			},
		});
		manager.upsertSession("p1", "ws1", 1000);
	});

	it("keeps a server below an exec'd agent closable and rejects stale closes of the agent and its ancestors", async () => {
		await manager.forceScan();
		for (const pid of [1002, 1003, 1004]) launchIds.set(pid, "1002-1700000000");
		expect((await close(3002)).success).toBe(false);
		expect((await close(3001)).success).toBe(false);
		await manager.forceScan();
		expect(listed()).toEqual([3003, 3004]);
		expect((await close(3003)).success).toBe(true);
		expect(killed).toEqual([1003]);
	});

	it("recovers unreadable launches from matching process instances after re-adoption", async () => {
		home = mkdtempSync(join(tmpdir(), "port-manager-"));
		const base = join(home, "agent-processes");
		for (const marker of [
			"1001-1700000000-child-450",
			"2001-1700000000-exec-451",
			"other",
			"1003-1700000000-exec-100",
		])
			mkdirSync(join(base, marker), { recursive: true });
		writeFileSync(join(base, "2002-1700000000-exec-452"), "unrelated");
		tokens.set(1001, "450");
		tokens.set(1003, "999");
		systemListeningPorts = listeningPorts;
		manager.unregisterSession("p1");
		manager.upsertSession("p1", "ws1", 1000);
		await manager.forceScan();
		expect(listed()).toEqual([3003, 3004]);
		expect((await close(3002)).success).toBe(false);
		expect((await close(3003)).success).toBe(true);
		expect(killed).toEqual([1003]);
		expect(existsSync(join(base, "2001-1700000000-exec-451"))).toBe(false);
		for (const entry of [
			"1001-1700000000-child-450",
			"other",
			"2002-1700000000-exec-452",
		])
			expect(existsSync(join(base, entry))).toBe(true);
	});

	it("refuses stale closes before and after hiding the wrapper's only socket", async () => {
		listeningPorts = listeningPorts.filter((p) => p.pid === 1001);
		await manager.forceScan();
		expect(listed()).toEqual([3001]);
		launchIds.set(1002, "1001-1700000000-child-");
		expect((await close(3001)).success).toBe(false);
		await manager.forceScan();
		expect(listed()).toEqual([]);
		expect((await close(3001)).success).toBe(false);
		expect(killed).toEqual([]);
		listeningPorts = [];
		await manager.forceScan();
		expect((await close(3001)).success).toBe(true);
	});

	it.each([
		"child",
		"exec",
	])("protects a nested %s launch separately from the outer lifecycle", async (mode) => {
		const agent = mode === "child" ? 1003 : 1002;
		for (const pid of [1001, 1002, 1003, 1004])
			launchIds.set(pid, "1001-123-exec-");
		await manager.forceScan();
		launchIds.set(agent, `1002-456-${mode}-`);
		launchIds.set(agent + 1, `1002-456-${mode}-`);
		expect((await close(agent + 2000)).success).toBe(false);
		await manager.forceScan();
		expect(listed()).not.toContain(agent + 2000);
		expect((await close(agent + 2001)).success).toBe(true);
		expect(killed).toEqual([agent + 1]);
	});

	it("protects the wrapper child before the host receives a hook", async () => {
		launchIds.set(1002, "1001-1700000000-child-");
		launchIds.set(1003, "1001-1700000000-child-");
		await manager.forceScan();
		expect(listed()).toEqual([3003, 3004]);
	});

	it("leaves the direct children of a native chat agent closable", async () => {
		manager.upsertSession("p1", "ws1", 1000, "agent");
		await manager.forceScan();
		expect(listed()).toEqual([3001, 3002, 3003, 3004]);
		expect((await close(3001)).success).toBe(true);
	});

	it("protects the CLI under an ACP adapter without hiding its servers", async () => {
		manager.upsertSession("p1", "ws1", 1000, "adapter");
		await manager.forceScan();
		expect(listed()).toEqual([3002, 3003, 3004]);
		expect((await close(3002)).success).toBe(true);
	});

	it("follows an adapter through a wrapper and a package shim only as far as the native agent", async () => {
		manager.upsertSession("p1", "ws1", 1000, "adapter");
		await manager.forceScan();
		for (const pid of [1002, 1003, 1004])
			launchIds.set(pid, "1001-1700000000-child-");
		args.set(1002, {
			executable: "/bin/fixture",
			args: ["/pkg/shim.js", "--mode", "interactive"],
		});
		args.set(1003, {
			executable: "/bin/fixture",
			args: ["--mode", "interactive"],
		});
		args.set(1004, { executable: "/bin/fixture", args: ["run", "server"] });
		expect((await close(3003)).success).toBe(false);
		await manager.forceScan();
		expect(listed()).toEqual([3004]);
		expect((await close(3004)).success).toBe(true);
		expect(killed).toEqual([1004]);
	});

	it("ignores launch evidence outside the process's ancestry", async () => {
		processTable.push({ pid: 2000, ppid: 1 });
		manager.upsertSession("p2", "ws1", 2000);
		listeningPorts.push({
			pid: 2000,
			port: 4000,
			address: "127.0.0.1",
			processName: "node",
		});
		launchIds.set(2000, "1001-1700000000-exec-");
		await manager.forceScan();
		expect(listed()).toContain(3001);
	});

	it.each([
		"linux",
		"darwin",
	])("follows a zero-argument package delegate but leaves an ordinary server closable on %s", async (platform) => {
		manager.upsertSession("p1", "ws1", 1000, "agent");
		processTable.push({ pid: 1005, ppid: 1000 });
		listeningPorts.push({
			pid: 1005,
			port: 3005,
			address: "127.0.0.1",
			processName: "node",
		});
		await manager.forceScan();
		const script = "/Users/A B/pkg/shim.js",
			native = "/Users/A B/pkg/native",
			server = "/work/server";
		if (platform === "darwin") {
			args = realTerminalEnv.parsePsArguments(
				`1000 node\n1001 ${native}\n1005 ${server}`,
				new Map([
					[1000, `node ${script}`],
					[1001, native],
					[1005, server],
				]),
			);
		} else {
			args.set(1000, { executable: "node", args: [script] });
			args.set(1001, { executable: native, args: [] });
			args.set(1005, { executable: server, args: [] });
		}
		expect((await close(3001)).success).toBe(false);
		await manager.forceScan();
		expect(listed()).toEqual([3002, 3003, 3004, 3005]);
		expect((await close(3005)).success).toBe(true);
		expect(killed).toEqual([1005]);
	});

	it("preserves the last scan and refuses to signal on failed inspection", async () => {
		await manager.forceScan();
		agentEnvError = true;
		await expect(manager.forceScan()).rejects.toThrow("inspection failed");
		expect(listed()).toContain(3002);
		expect((await close(3002)).success).toBe(false);
		expect(killed).toEqual([]);
	});

	it.each([
		"agent",
		"adapter",
	] as const)("recognizes a package handoff in an unwrapped %s chat", async (kind) => {
		manager.upsertSession("p1", "ws1", 1000, kind);
		const shim = kind === "adapter" ? 1001 : 1000;
		await manager.forceScan();
		args = realTerminalEnv.parsePsArguments(
			`${shim} node\n${shim + 1} /Users/A B/pkg/native\n${shim + 2} /Users/A B/pkg/native`,
			new Map([
				[shim, "node /Users/A B/pkg/shim.js app-server"],
				[shim + 1, "/Users/A B/pkg/native app-server"],
				[shim + 2, "/Users/A B/pkg/native serve"],
			]),
		);
		expect((await close(shim + 2001)).success).toBe(false);
		await manager.forceScan();
		expect(listed()).not.toContain(shim + 2001);
		expect((await close(shim + 2002)).success).toBe(true);
		expect(killed).toEqual([shim + 2]);
	});

	it("bounds passive probes but checks the entire subtree of a stale close", async () => {
		listeningPorts = listeningPorts.filter((p) => p.pid === 1001);
		for (let i = 0; i < 240; i++)
			processTable.push({ pid: 2000 + i, ppid: 1001 });
		await manager.forceScan();
		expect(inspected.length).toBeLessThanOrEqual(18);
		expect(inspected).not.toContain(1004);
		launchIds.set(1004, "1004-1700000000");
		expect((await close(3001)).success).toBe(false);
		expect(inspected.indexOf(1004)).toBeGreaterThan(200);
		expect(killed).toEqual([]);
	});

	it("refuses a replacement PID with the same listener tuple during close", async () => {
		await manager.forceScan();
		tokens.set(1002, "450");
		onLaunchRead = () => tokens.set(1002, "451");
		expect((await close(3002)).success).toBe(false);
		expect(killed).toEqual([]);
	});

	it("keeps a slow launch protected across clock changes, then ignores a reused pid", async () => {
		for (const epoch of [1700000000, 1700000100, 1699999900]) {
			launchIds.set(1002, `1002-${epoch}-exec-450`);
			tokens.set(1002, "450");
			await manager.forceScan();
			expect(listed()).toEqual([3003, 3004]);
		}
		tokens.set(1002, "451");
		await manager.forceScan();
		expect(listed()).toContain(3002);
		expect((await close(3002)).success).toBe(true);
		expect(killed).toEqual([1002]);
	});
});
