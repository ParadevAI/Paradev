import { expect, test } from "bun:test";
import { ForwardTokens } from "./forward-tokens";

const RELAY_HOST = "https://relay.test/hosts/org:machine";
const GATE_HOST = "https://ws1-4879.sandbox.test";

test("a gate host gets only its own ticket, never the relay token", async () => {
	const tokens = new ForwardTokens(async () => "jwt");
	expect(await tokens.tokenFor(RELAY_HOST)).toBe("jwt");

	tokens.markGateHost(GATE_HOST);
	expect(await tokens.tokenFor(GATE_HOST)).toBeNull();
	tokens.setHostToken(GATE_HOST, "ticket");
	expect(await tokens.tokenFor(GATE_HOST)).toBe("ticket");
	tokens.setHostToken(GATE_HOST, null);
	expect(await tokens.tokenFor(GATE_HOST)).toBeNull();
});

test("after sign-out no previous ticket is handed out", async () => {
	const tokens = new ForwardTokens(async () => null);
	tokens.setHostToken(GATE_HOST, "ticket");
	tokens.clearCredentials();
	expect(await tokens.tokenFor(RELAY_HOST)).toBeNull();
	expect(await tokens.tokenFor(GATE_HOST)).toBeNull();
});
