import { expect, test } from "bun:test";
import { isAfterTarget } from "./isAfterTarget";

test("an approval with no target and no row above is not after its target", () => {
	const approval = { id: "approval:1", kind: "approval_request" };
	expect(isAfterTarget(approval, undefined)).toBe(false);
});
