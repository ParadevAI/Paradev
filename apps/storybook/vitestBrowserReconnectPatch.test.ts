import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

// Guards the bun patch on @vitest/browser (patches/README.md). Without it, a story file whose
// first socket drops on a slow CI runner never starts, and the Stories job fails after 60 s.
const repoRoot = join(import.meta.dir, "../..");
const RECONNECT_DELAY_MS = 2000;

type Listener = () => void;

class FakeWebSocket {
	static instances: FakeWebSocket[] = [];
	readonly OPEN = 1;
	readyState = 0;
	private listeners = new Map<string, Listener[]>();

	constructor() {
		FakeWebSocket.instances.push(this);
	}

	addEventListener(type: string, listener: Listener) {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
	}

	send() {}

	emit(type: "open" | "close") {
		if (type === "open") this.readyState = this.OPEN;
		for (const listener of this.listeners.get(type) ?? []) listener();
	}
}

const scheduled: { callback: () => void; delay: number }[] = [];
const globals = globalThis as Record<string, unknown>;
const original = {
	WebSocket: globals.WebSocket,
	setTimeout: globals.setTimeout,
	window: globals.window,
	location: globals.location,
};
const realSetTimeout = globalThis.setTimeout;

beforeAll(() => {
	globals.WebSocket = FakeWebSocket;
	globals.setTimeout = (callback: () => void, delay: number) => {
		scheduled.push({ callback, delay });
		return scheduled.length;
	};
	globals.location = { protocol: "http:", hostname: "localhost", port: "1" };
	globals.window = globalThis;
	globals.__vitest_browser_runner__ = {
		sessionId: "session",
		testerId: "tester",
		type: "tester",
		method: "run",
		config: { name: "storybook" },
	};
});

afterAll(() => {
	Object.assign(globals, original);
	delete globals.__vitest_browser_runner__;
});

test("every resolved @vitest/browser version is patched", () => {
	const patched: Record<string, string> =
		JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"))
			.patchedDependencies ?? {};
	const resolved = [
		...readFileSync(join(repoRoot, "bun.lock"), "utf8").matchAll(
			/"(?:[^"]+\/)?@vitest\/browser": \["(@vitest\/browser@[^"]+)"/g,
		),
	].map((match) => match[1]);

	expect(resolved.length).toBeGreaterThan(0);
	for (const version of resolved) {
		expect(patched[version]).toBeString();
	}
});

test("a waiter from before a dropped socket resolves when the reconnect opens", async () => {
	const providerRequire = createRequire(
		createRequire(import.meta.url).resolve("@vitest/browser-playwright"),
	);
	const clientPath = join(
		dirname(providerRequire.resolve("@vitest/browser")),
		"client.js",
	);
	const { client } = await import(clientPath);

	const waiter: Promise<void> = client.waitForConnection();
	FakeWebSocket.instances[0]?.emit("close");
	scheduled.find((timer) => timer.delay === RECONNECT_DELAY_MS)?.callback();
	expect(FakeWebSocket.instances).toHaveLength(2);
	FakeWebSocket.instances[1]?.emit("open");

	const outcome = await Promise.race([
		waiter.then(() => "resolved"),
		new Promise((resolve) => realSetTimeout(() => resolve("pending"), 0)),
	]);
	expect(outcome).toBe("resolved");
});
