import { expect, test } from "bun:test";
import { optionRole } from "./optionRole";

test("trusts the kind the agent sent over the label", () => {
	expect(
		optionRole({ optionId: "x", label: "Yes", kind: "reject_always" }),
	).toBe("reject");
	expect(
		optionRole({ optionId: "x", label: "Always", kind: "allow_once" }),
	).toBe("allow_once");
});

test("reads the scope from the id and label when there is no kind", () => {
	expect(optionRole({ optionId: "no", label: "No" })).toBe("reject");
	expect(
		optionRole({
			optionId: "acceptForSession",
			label: "Approve for the rest of this session",
		}),
	).toBe("allow_always");
	expect(optionRole({ optionId: "yes", label: "Just this time" })).toBe(
		"allow_once",
	);
});

test("does not take a grant of unsaid scope for the narrow one", () => {
	expect(optionRole({ optionId: "yes", label: "Yes" })).toBe("allow");
});
