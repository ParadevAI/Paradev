import { expect, test } from "bun:test";
import { connectionShown } from "./connectionShown";

test("a cloud box shows no connecting state", () => {
	expect(connectionShown({ cloud: true, state: "connecting" })).toBeNull();
});

test("a cloud box shows no reconnecting state", () => {
	expect(connectionShown({ cloud: true, state: "reconnecting" })).toBeNull();
});

test("a cloud box shows no failed state", () => {
	expect(connectionShown({ cloud: true, state: "error" })).toBeNull();
});

test("a cloud box still shows a refusal", () => {
	expect(connectionShown({ cloud: true, state: "denied" })).toBe("denied");
});

test("a computer's host shows its connecting state", () => {
	expect(connectionShown({ cloud: false, state: "connecting" })).toBe(
		"connecting",
	);
});

test("a computer's host shows its failed state", () => {
	expect(connectionShown({ cloud: false, state: "error" })).toBe("error");
});
