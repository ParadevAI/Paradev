import { describe, expect, test } from "bun:test";
import { createHostClient } from "@superset/tools";
import {
	canWakeAndRetry,
	HostServiceUnreachableError,
	hostServiceCall,
} from "./host-service-client";

describe("canWakeAndRetry", () => {
	const stopped = new HostServiceUnreachableError("stopped", 410);
	const badGateway = new HostServiceUnreachableError("proxy", 502);
	const dropped = new HostServiceUnreachableError("network");

	test("a query is retried after any failure where host-service did not answer", () => {
		for (const error of [stopped, badGateway, dropped]) {
			expect(canWakeAndRetry("query", error)).toBe(true);
		}
	});

	test("a mutation is retried only after a stopped box's 410", () => {
		expect(canWakeAndRetry("mutation", stopped)).toBe(true);
		expect(canWakeAndRetry("mutation", badGateway)).toBe(false);
		expect(canWakeAndRetry("mutation", dropped)).toBe(false);
	});

	test("an error host-service answered is never retried", () => {
		expect(canWakeAndRetry("query", new Error("host said no"))).toBe(false);
	});
});

describe("hostServiceCall", () => {
	test("keeps the tRPC code of an error the host answered with", async () => {
		const server = Bun.serve({
			port: 0,
			hostname: "127.0.0.1",
			fetch: () =>
				Response.json(
					{
						error: {
							json: {
								message: "Terminal session is not active",
								code: -32004,
								data: { code: "NOT_FOUND", httpStatus: 404 },
							},
						},
					},
					{ status: 404 },
				),
		});
		try {
			const host = createHostClient((path, type, input) =>
				hostServiceCall(
					{
						relayUrl: `http://127.0.0.1:${server.port}`,
						organizationId: "org-1",
						hostId: "host-1",
						jwt: "jwt",
					},
					path,
					type,
					input,
				),
			);
			const error = await host.terminal.snapshot
				.query({ workspaceId: "w", terminalId: "t" })
				.catch((caught: unknown) => caught);
			expect((error as { data?: { code?: string } }).data?.code).toBe(
				"NOT_FOUND",
			);
		} finally {
			server.stop(true);
		}
	});
});
