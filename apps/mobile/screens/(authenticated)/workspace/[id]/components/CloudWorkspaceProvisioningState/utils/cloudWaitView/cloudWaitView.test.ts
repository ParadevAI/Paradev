import { expect, test } from "bun:test";
import { cloudWaitView } from "./cloudWaitView";

test("an awake or asleep workspace waits with a small indicator, not the start steps", () => {
	const view = (status: "provisioning" | "awake" | "asleep", stuck = false) =>
		cloudWaitView({ status, unreachable: true, stuck });
	expect(view("awake")).toBe("wait");
	expect(view("asleep")).toBe("wait");
	expect(view("asleep", true)).toBe("unreachable");
	expect(view("provisioning")).toBe("steps");
});
