import { describe, expect, it } from "bun:test";
import { kindFromLabel, pickApprovalOption } from "./approvalOption";

describe("pickApprovalOption", () => {
	it("takes the session option over a saved rule for accept_for_session", () => {
		const options = [
			{ optionId: "allow_once", label: "Yes", kind: "allow_once" as const },
			{
				optionId: "accept_execpolicy_amendment",
				label: "Yes, and don't ask again for `new-session`",
				kind: "allow_always" as const,
			},
			{
				optionId: "allow_for_session",
				label: "Yes",
				kind: "allow_always" as const,
			},
		];
		expect(pickApprovalOption(options, "accept_for_session")?.optionId).toBe(
			"allow_for_session",
		);
		expect(
			pickApprovalOption(options.slice(0, 2), "accept_for_session")?.optionId,
		).toBe("allow_once");
	});

	it("does not take a rule for every future session as the session option", () => {
		const options = [
			{ optionId: "once", label: "Yes", kind: "allow_once" as const },
			{
				optionId: "allow_all_future_session",
				label: "Yes",
				kind: "allow_always" as const,
			},
		];
		expect(pickApprovalOption(options, "accept_for_session")?.optionId).toBe(
			"once",
		);
	});

	it("reads an option without a kind by its whole id", () => {
		const options = ["do_not_allow", "allow_always", "deny", "allow"].map(
			(optionId) => ({ optionId, label: "No, yes, allow, reject" }),
		);
		expect(pickApprovalOption(options, "accept")?.optionId).toBe("allow");
		expect(pickApprovalOption(options, "decline")?.optionId).toBe("deny");
		expect(pickApprovalOption(options.slice(0, 2), "accept")).toBeUndefined();
	});

	it("does not guess between several one-time options for a grant", () => {
		const options = ["Yes, and always allow", "Yes", "No"].map(
			(label, index) => ({
				optionId: `choice-${index}`,
				label,
				kind: "allow_once" as const,
			}),
		);
		expect(pickApprovalOption(options, "accept")).toBeUndefined();
		expect(pickApprovalOption(options, "accept_for_session")).toBeUndefined();
		expect(pickApprovalOption(options, "decline")).toBeUndefined();
	});
});

describe("kindFromLabel", () => {
	it.each([
		["Allow once", "allow_once"],
		["Allow all edits this session", "allow_always"],
		["Always allow Bash(node:*) (save to project settings)", "allow_always"],
		["Deny and tell the agent what to do instead", "reject_once"],
		["Don't allow", undefined],
		["Allow and don't ask again", undefined],
	])("reads %p as %p", (label, kind) => {
		expect(kindFromLabel(label)).toBe(kind as ReturnType<typeof kindFromLabel>);
	});
});
