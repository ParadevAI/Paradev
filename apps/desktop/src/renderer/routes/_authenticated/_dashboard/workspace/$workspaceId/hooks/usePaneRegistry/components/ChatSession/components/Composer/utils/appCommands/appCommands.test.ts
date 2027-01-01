import { describe, expect, mock, test } from "bun:test";
import type { ComposerActionContext } from "@superset/chat-ui/PromptInput";
import { APP_COMMANDS, type AppCommandContext } from "./appCommands";

const NOOP = () => {};
const PLAN = {
	active: false,
	enter: NOOP,
	leave: NOOP,
	startWith: { modeId: "plan" },
};

function availableNames(context: AppCommandContext): string[] {
	return APP_COMMANDS.filter((command) => command.available(context)).map(
		(command) => command.name,
	);
}

function listedNames(context: AppCommandContext): string[] {
	return APP_COMMANDS.filter(
		(command) =>
			command.available(context) && (command.listed?.(context) ?? true),
	).map((command) => command.name);
}

function command(name: string) {
	const found = APP_COMMANDS.find((entry) => entry.name === name);
	if (!found) throw new Error(`no /${name}`);
	return found;
}

const COMPOSER: ComposerActionContext = {
	insertChip: NOOP,
	attachFiles: NOOP,
	openPanel: NOOP,
	query: "",
};

describe("APP_COMMANDS", () => {
	test("offers a command only when the chat can carry it out", () => {
		expect(availableNames({})).toEqual(["attach"]);
		expect(
			listedNames({
				newChat: NOOP,
				openModelPicker: NOOP,
				fast: { on: false, set: NOOP },
				plan: PLAN,
				fork: { targets: ["workspace"], run: NOOP },
				openHistory: NOOP,
				openMcp: NOOP,
				openStatus: NOOP,
				openFind: NOOP,
				createAutomation: NOOP,
			}),
		).toEqual([
			"new",
			"model",
			"fast",
			"plan",
			"fork",
			"resume",
			"mcp",
			"status",
			"find",
			"attach",
			"automation",
		]);
		const inPlan = { plan: { ...PLAN, active: true } };
		expect(availableNames(inPlan)).toEqual(["plan", "default", "attach"]);
		expect(listedNames(inPlan)).toEqual(["default", "attach"]);
	});

	test("runs with parsed arguments and refuses ones it does not take", () => {
		const set = mock((_on: boolean) => {});
		const run = mock((_target: string) => {});
		const createAutomation = mock((_prompt: string) => {});
		const context: AppCommandContext = {
			newChat: NOOP,
			fast: { on: true, set },
			fork: { targets: ["workspace", "worktree"], run },
			createAutomation,
		};
		expect(command("fast").run(context, "", COMPOSER)).toBe("done");
		expect(set).toHaveBeenLastCalledWith(false);
		expect(command("fork").run(context, "worktree", COMPOSER)).toBe("done");
		expect(run).toHaveBeenLastCalledWith("worktree");
		expect(command("automation").run(context, "check CI", COMPOSER)).toBe(
			"done",
		);
		expect(createAutomation).toHaveBeenLastCalledWith("check CI");
		expect(command("new").run(context, "please", COMPOSER)).toBe("bad-args");
		expect(command("automation").run(context, "", COMPOSER)).toBe("bad-args");
		expect(command("fast").run(context, "faster", COMPOSER)).toBe("bad-args");
	});

	test("sends the text after /plan as a prompt, and no other command's", () => {
		const context: AppCommandContext = { newChat: NOOP, plan: PLAN };
		expect(command("plan").promptSetup?.(context)).toEqual({
			apply: PLAN.enter,
			startWith: PLAN.startWith,
		});
		expect(command("plan").promptSetup?.({})).toBeUndefined();
		expect(command("default").run(context, "some text", COMPOSER)).toBe(
			"bad-args",
		);
		expect(
			APP_COMMANDS.filter((entry) => entry.promptSetup).map(
				(entry) => entry.name,
			),
		).toEqual(["plan"]);
	});

	test("explains an unavailable fast mode instead of passing /fast to the agent", () => {
		const explainUnavailable = mock(() => {});
		const context: AppCommandContext = { fast: { explainUnavailable } };
		expect(availableNames(context)).toContain("fast");
		expect(listedNames(context)).not.toContain("fast");
		expect(command("fast").run(context, "on", COMPOSER)).toBe("done");
		expect(explainUnavailable).toHaveBeenCalledTimes(1);
	});

	test("controls a running goal itself and leaves the rest of /goal to the agent", () => {
		const clear = mock(NOOP);
		const context: AppCommandContext = { goal: { clear } };
		const goal = command("goal");
		expect(availableNames({ goal: {} })).toContain("goal");
		expect(goal.sentToAgent?.(context, "fix the tests")).toBe(true);
		expect(goal.sentToAgent?.(context, "")).toBe(true);
		expect(goal.sentToAgent?.(context, "pause")).toBe(true);
		expect(goal.sentToAgent?.({ goal: {} }, "clear")).toBe(true);
		expect(goal.sentToAgent?.(context, "Clear")).toBe(false);
		expect(goal.sentToAgent?.(context, "stop")).toBe(false);
		goal.run(context, "Clear", COMPOSER);
		expect(clear).toHaveBeenCalledTimes(1);
	});
});
