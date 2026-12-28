import { expect, test } from "bun:test";
import { hasConnectorAccount } from "./hasConnectorAccount";

test("an API that does not send connectorConnected is read by the listed accounts", () => {
	expect(hasConnectorAccount({ connections: [{}] })).toBe(true);
	expect(hasConnectorAccount({ connections: [] })).toBe(false);
	expect(
		hasConnectorAccount({ connections: [], connectorConnected: true }),
	).toBe(true);
});
