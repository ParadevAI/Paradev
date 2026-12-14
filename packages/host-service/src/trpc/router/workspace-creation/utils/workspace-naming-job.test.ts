import { describe, expect, test } from "bun:test";
import {
	branchNameFromTitle,
	decideNaming,
	isUsableChatTitle,
} from "./workspace-naming-job";

const names = { title: "Fix login", branchName: "fix-login" };
const base = {
	names,
	canRenameBranch: true,
	attempt: 1,
	prompt: "Fix the login bug.",
	hasAgent: true,
	hasAgentReply: false,
};

describe("decideNaming", () => {
	test("applies title and branch when names came back and the branch is still automatic", () => {
		expect(decideNaming(base)).toEqual({
			title: "Fix login",
			branchName: "fix-login",
			pending: false,
			gaveUp: false,
		});
	});

	test("keeps the branch when it was pushed, switched or the probe said no", () => {
		expect(
			decideNaming({ ...base, canRenameBranch: false }).branchName,
		).toBeNull();
	});

	test("a vague first pass applies the guess, keeps the row pending and holds the branch", () => {
		expect(decideNaming({ ...base, names: { ...names, vague: true } })).toEqual(
			{
				title: "Fix login",
				branchName: null,
				pending: true,
				gaveUp: false,
			},
		);
		expect(
			decideNaming({
				...base,
				names: { ...names, vague: true },
				hasAgentReply: true,
			}).pending,
		).toBe(false);
	});

	test("a failed first attempt falls back to the prompt title and stays pending", () => {
		expect(decideNaming({ ...base, names: null })).toEqual({
			title: "Fix the login bug",
			branchName: null,
			pending: true,
			gaveUp: false,
		});
		expect(decideNaming({ ...base, names: null, attempt: 2 }).title).toBeNull();
	});

	test("a failed branch probe counts as a failed attempt", () => {
		expect(decideNaming({ ...base, canRenameBranch: null }).pending).toBe(true);
	});

	test("gives up after the last attempt, and at once without an agent", () => {
		expect(decideNaming({ ...base, names: null, attempt: 3 })).toMatchObject({
			pending: false,
			gaveUp: true,
		});
		expect(
			decideNaming({ ...base, names: null, hasAgent: false }),
		).toMatchObject({
			pending: false,
			gaveUp: true,
		});
	});
});

describe("isUsableChatTitle", () => {
	const prompt =
		"please debug why  workspace naming is now broken, and check whether ACP has a native thread name";

	test("the prompt echoed back, whole or cut short, is not a title", () => {
		expect(isUsableChatTitle(prompt, prompt)).toBe(false);
		expect(isUsableChatTitle("Please debug why workspace…", prompt)).toBe(
			false,
		);
		expect(isUsableChatTitle(prompt.slice(0, 70), prompt)).toBe(false);
	});

	test("an agent's placeholder is not a title", () => {
		expect(
			isUsableChatTitle("New session - 2026-01-01T00:00:00.000Z", prompt),
		).toBe(false);
		expect(isUsableChatTitle("Untitled", prompt)).toBe(false);
	});

	test("a title the agent wrote is used", () => {
		expect(isUsableChatTitle("Workspace naming with ACP", prompt)).toBe(true);
		expect(isUsableChatTitle("New chat sidebar design", prompt)).toBe(true);
		expect(isUsableChatTitle("Please debug why workspace naming", prompt)).toBe(
			true,
		);
	});
});

describe("branchNameFromTitle", () => {
	test("keeps whole words within the branch budget", () => {
		expect(branchNameFromTitle("Consistent hashing ring node departure")).toBe(
			"consistent-hashing-ring-node",
		);
		expect(branchNameFromTitle("Login token expiry")).toBe(
			"login-token-expiry",
		);
	});
});
