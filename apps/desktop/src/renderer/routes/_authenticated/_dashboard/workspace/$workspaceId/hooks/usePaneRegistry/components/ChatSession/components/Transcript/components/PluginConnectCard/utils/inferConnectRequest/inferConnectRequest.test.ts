import { describe, expect, test } from "bun:test";
import { inferConnectRequest } from "./inferConnectRequest";

const BASE = { plugin: "neon", connector: "neon_mcp", connectorLabel: "Neon" };

describe("inferConnectRequest", () => {
	test("asks to connect when the user has no account", () => {
		expect(
			inferConnectRequest({
				...BASE,
				connections: [{ id: "org", needsReauth: false, ownerKind: "org" }],
			}),
		).toMatchObject({ reason: "not_connected", accounts: [] });
	});

	test("asks to reconnect the accounts that expired", () => {
		expect(
			inferConnectRequest({
				...BASE,
				connections: [
					{
						id: "c1",
						needsReauth: true,
						ownerKind: "user",
						externalUserLabel: "maya@acme.dev",
					},
				],
			}),
		).toMatchObject({
			reason: "expired",
			accounts: [{ connectionId: "c1", label: "maya@acme.dev" }],
		});
	});
});
