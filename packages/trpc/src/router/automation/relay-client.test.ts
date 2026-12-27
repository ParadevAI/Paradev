import { afterAll, describe, expect, test } from "bun:test";
import { HostTimeoutError, hostServiceMutation } from "./relay-client";

const silentHost = Bun.serve({
	port: 0,
	fetch: () => new Promise<Response>(() => {}),
});

afterAll(() => {
	silentHost.stop(true);
});

describe("hostServiceMutation", () => {
	test("names the procedure and the deadline when the host does not answer", async () => {
		const call = hostServiceMutation(
			{
				baseUrl: `http://localhost:${silentHost.port}`,
				headers: {},
				timeoutMs: 100,
			},
			"workspaces.create",
			{},
		);

		await expect(call).rejects.toBeInstanceOf(HostTimeoutError);
		await expect(call).rejects.toThrow(
			"workspaces.create: no response within 0.1s",
		);
	});
});
