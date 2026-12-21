import { describe, expect, test } from "bun:test";
import { connectionStillHolds } from "./account-identity";
import type { ConnectorTx } from "./trigger-pins";

function txWith(row: Record<string, unknown> | null) {
	const lockModes: string[] = [];
	const chain = {
		from: () => chain,
		where: () => chain,
		for: (mode: string) => {
			lockModes.push(mode);
			return Promise.resolve(row ? [row] : []);
		},
	};
	const tx = { select: () => chain } as unknown as ConnectorTx;
	return { tx, lockModes };
}

const row = (connector: string, accessToken: string) => ({
	connector,
	authMethod: "oauth2",
	accessToken,
});

describe("connectionStillHolds", () => {
	test("refuses a grant after a reconnect replaced the token of an identity that cannot tell accounts apart", async () => {
		const { tx, lockModes } = txWith(row("tavily_mcp", "enc-new"));
		expect(await connectionStillHolds(tx, "conn-1", "enc-old")).toBe(false);
		expect(lockModes).toEqual(["update"]);
	});

	test("keeps the grant when that token is unchanged", async () => {
		const { tx } = txWith(row("tavily_mcp", "enc-old"));
		expect(await connectionStillHolds(tx, "conn-1", "enc-old")).toBe(true);
	});

	test("keeps the grant when the identity names the account", async () => {
		const { tx } = txWith(row("linear_mcp", "enc-new"));
		expect(await connectionStillHolds(tx, "conn-1", "enc-old")).toBe(true);
	});

	test("refuses a grant for a deleted connection", async () => {
		const { tx } = txWith(null);
		expect(await connectionStillHolds(tx, "conn-1", "enc-old")).toBe(false);
	});
});
