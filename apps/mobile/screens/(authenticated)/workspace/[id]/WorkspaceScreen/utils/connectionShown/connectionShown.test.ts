import { expect, test } from "bun:test";
import { connectionShown } from "./connectionShown";

test("a cloud box shows no connecting, reconnecting or failed state", () => {
	expect(connectionShown({ cloud: true, state: "connecting" })).toBeNull();
	expect(connectionShown({ cloud: true, state: "reconnecting" })).toBeNull();
	expect(connectionShown({ cloud: true, state: "error" })).toBeNull();
});

test("a cloud box still shows a refusal", () => {
	expect(connectionShown({ cloud: true, state: "denied" })).toBe("denied");
});

test("a computer's host shows every state", () => {
	expect(connectionShown({ cloud: false, state: "connecting" })).toBe(
		"connecting",
	);
	expect(connectionShown({ cloud: false, state: "error" })).toBe("error");
});
