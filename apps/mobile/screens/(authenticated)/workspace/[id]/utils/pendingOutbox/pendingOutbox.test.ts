import { expect, test } from "bun:test";
import { pendingOutbox } from "./pendingOutbox";

test("a held prompt's row is keyed by the client id it is sent with", () => {
	const [entry] = pendingOutbox([[{ type: "text", text: "hi" }]], ["c1"]);
	expect(entry?.clientId).toBe("c1");
});
