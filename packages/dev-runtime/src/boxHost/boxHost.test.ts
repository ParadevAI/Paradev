import { describe, expect, it } from "bun:test";
import { ExecClientError, type ExecFetch } from "@superset/exec-server/client";
import { type BoxLease, createBoxHost } from "./boxHost.ts";

interface Sent {
	url: string;
	token: string | undefined;
	body: Record<string, unknown>;
}

function fakeBox(options: { rejected?: Set<string> } = {}) {
	const sent: Sent[] = [];
	const fetch: ExecFetch = async (url, init) => {
		const headers = init.headers as Record<string, string>;
		const token = headers.authorization?.replace("Bearer ", "");
		sent.push({ url, token, body: JSON.parse(String(init.body)) });
		if (token === undefined || options.rejected?.has(token)) {
			return Response.json(
				{ error: { code: "UNAUTHORIZED", message: "Unauthorized" } },
				{ status: 401 },
			);
		}
		if (url.endsWith("/process/start")) {
			return Response.json({ processId: "p1", status: "running", pid: 1 });
		}
		return Response.json({ processes: [] });
	};
	return { fetch, sent };
}

function leases(expiresAt: number) {
	const calls: string[] = [];
	const ensureBox = async (boxKey: string): Promise<BoxLease> => {
		calls.push(boxKey);
		return {
			boxId: "box-1",
			url: `http://box-${calls.length}`,
			token: `token-${calls.length}`,
			expiresAt,
		};
	};
	return { ensureBox, calls };
}

const NOW = 1_000_000;
const LATER = NOW + 10 * 60_000;

describe("createBoxHost", () => {
	it("does not start the box before the first call", () => {
		const { ensureBox, calls } = leases(LATER);
		createBoxHost({ boxKey: "dev-1", ensureBox, now: () => NOW });
		expect(calls).toEqual([]);
	});

	it("starts the box once for the first call and for two calls at once", async () => {
		const { ensureBox, calls } = leases(LATER);
		const box = fakeBox();
		const host = createBoxHost({
			boxKey: "dev-1",
			ensureBox,
			now: () => NOW,
			fetch: box.fetch,
		});
		await Promise.all([host.processList({}), host.processList({})]);
		await host.processList({});
		expect(calls).toEqual(["dev-1"]);
		expect(box.sent.map((request) => request.url)).toEqual([
			"http://box-1/exec/v1/process/list",
			"http://box-1/exec/v1/process/list",
			"http://box-1/exec/v1/process/list",
		]);
	});

	it("renews a token near its end before the call", async () => {
		const { ensureBox, calls } = leases(NOW + 30_000);
		const box = fakeBox();
		let clock = NOW - 60_000;
		const host = createBoxHost({
			boxKey: "dev-1",
			ensureBox,
			now: () => clock,
			fetch: box.fetch,
		});
		await host.processList({});
		clock = NOW;
		await host.processList({});
		expect(calls).toHaveLength(2);
		expect(box.sent.map((request) => request.token)).toEqual([
			"token-1",
			"token-2",
		]);
	});

	it("renews once after a 401 and retries the call once", async () => {
		const { ensureBox, calls } = leases(LATER);
		const box = fakeBox({ rejected: new Set(["token-1"]) });
		const host = createBoxHost({
			boxKey: "dev-1",
			ensureBox,
			now: () => NOW,
			fetch: box.fetch,
		});
		await host.processList({});
		expect(calls).toHaveLength(2);
		expect(box.sent.map((request) => request.url)).toEqual([
			"http://box-1/exec/v1/process/list",
			"http://box-2/exec/v1/process/list",
		]);
	});

	it("gives a second 401 to the caller", async () => {
		const { ensureBox, calls } = leases(LATER);
		const box = fakeBox({ rejected: new Set(["token-1", "token-2"]) });
		const host = createBoxHost({
			boxKey: "dev-1",
			ensureBox,
			now: () => NOW,
			fetch: box.fetch,
		});
		const error = await host.processList({}).catch((caught) => caught);
		expect(error).toBeInstanceOf(ExecClientError);
		expect(error.isAuthError).toBe(true);
		expect(calls).toHaveLength(2);
		expect(box.sent).toHaveLength(2);
	});

	it("sends the definition env under the call env on processStart", async () => {
		const { ensureBox } = leases(LATER);
		const box = fakeBox();
		const host = createBoxHost({
			boxKey: "dev-1",
			ensureBox,
			env: { HOME: "/home/dev", PATH: "/usr/bin" },
			now: () => NOW,
			fetch: box.fetch,
		});
		await host.processStart({
			callId: "c1",
			sessionId: "s1",
			command: "ls",
			env: { PATH: "/opt/bin" },
		});
		expect(box.sent[0]?.body.env).toEqual({
			HOME: "/home/dev",
			PATH: "/opt/bin",
		});
	});
});
