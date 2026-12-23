import { expect, test } from "bun:test";
import { TunnelClient } from "./tunnel-client";

async function exerciseDial({
	delayMs,
	rejectFirst = false,
}: {
	delayMs: number;
	rejectFirst?: boolean;
}) {
	let attempts = 0;
	let requests = 0;
	let resultResolve: (value: string) => void = () => {};
	const result = new Promise<string>((resolve) => {
		resultResolve = resolve;
	});
	const local = Bun.serve({
		port: 0,
		fetch(request) {
			requests++;
			expect(request.headers.get("authorization")).toBe("Bearer test-secret");
			expect(request.headers.get("x-superset-relayed")).toBe("1");
			return new Response("proxied successfully");
		},
	});
	const relay = Bun.serve<{ control: boolean }>({
		port: 0,
		async fetch(request, server) {
			const control = new URL(request.url).pathname === "/v2/control";
			if (!control) {
				attempts++;
				if (rejectFirst && attempts === 1) {
					return new Response("temporary failure", { status: 503 });
				}
				await Bun.sleep(delayMs);
			}
			if (server.upgrade(request, { data: { control } })) return;
			return new Response("upgrade failed", { status: 400 });
		},
		websocket: {
			open(socket) {
				if (socket.data.control) {
					socket.send(
						JSON.stringify({
							type: "stream:dial",
							ticket: "test-ticket",
							kind: "http",
							path: "/health",
						}),
					);
				} else {
					socket.send(
						JSON.stringify({
							type: "http:request",
							method: "GET",
							path: "/health",
							headers: {},
						}),
					);
					socket.send(JSON.stringify({ type: "http:end" }));
				}
			},
			message(socket, data) {
				if (typeof data !== "string") return;
				const frame = JSON.parse(data);
				if (frame.type === "ping")
					socket.send(JSON.stringify({ type: "pong" }));
				if (frame.type === "stream:dial-failed") resultResolve("failed");
				if (frame.type === "http:response") expect(frame.status).toBe(200);
				if (frame.type === "http:end") resultResolve("success");
			},
		},
	});
	const client = new TunnelClient({
		relayUrl: `http://127.0.0.1:${relay.port}`,
		hostId: "org:host",
		getAuthToken: async () => "test-token",
		localPort: local.port ?? 0,
		hostServiceSecret: "test-secret",
	});
	const start = performance.now();
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		await client.connect();
		const outcome = await Promise.race([
			result,
			new Promise<never>((_, reject) => {
				timer = setTimeout(
					() => reject(new Error("Dial did not settle")),
					40_000,
				);
			}),
		]);
		return {
			outcome,
			attempts,
			requests,
			elapsedMs: performance.now() - start,
		};
	} finally {
		clearTimeout(timer);
		client.close();
		relay.stop(true);
		local.stop(true);
	}
}

test("real sockets recover from a rejected upgrade and a slow retry", async () => {
	const result = await exerciseDial({ delayMs: 4_500, rejectFirst: true });
	expect(result.outcome).toBe("success");
	expect(result.attempts).toBe(2);
	expect(result.requests).toBe(1);
}, 45_000);

async function withControlSocket(
	answerPings: boolean,
	run: (connects: () => number) => Promise<void>,
): Promise<void> {
	let connects = 0;
	const relay = Bun.serve({
		port: 0,
		fetch(request, server) {
			if (server.upgrade(request)) return;
			return new Response("upgrade failed", { status: 400 });
		},
		websocket: {
			open() {
				connects++;
			},
			message(socket, data) {
				if (answerPings && data === '{"type":"ping"}')
					socket.send('{"type":"pong"}');
			},
		},
	});
	const client = new TunnelClient({
		relayUrl: `http://127.0.0.1:${relay.port}`,
		hostId: "org:host",
		getAuthToken: async () => "test-token",
		localPort: 0,
		hostServiceSecret: "test-secret",
		timing: { pingIntervalMs: 20, pongTimeoutMs: 200, watchdogIntervalMs: 20 },
	});
	try {
		await client.connect();
		await run(() => connects);
	} finally {
		client.close();
		relay.stop(true);
	}
}

test("a control socket whose pings go unanswered is replaced", async () => {
	await withControlSocket(false, async (connects) => {
		const deadline = Date.now() + 3_000;
		while (connects() < 2 && Date.now() < deadline) await Bun.sleep(10);
		expect(connects()).toBeGreaterThanOrEqual(2);
	});
});

test("a control socket whose pings are answered stays up", async () => {
	await withControlSocket(true, async (connects) => {
		await Bun.sleep(500);
		expect(connects()).toBe(1);
	});
});
