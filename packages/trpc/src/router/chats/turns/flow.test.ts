import { describe, expect, test } from "bun:test";
import type { StepState } from "@superset/dev-runtime/runTurnStep";
import { waitedInput } from "@superset/dev-runtime/subagents";
import { MAX_STEPS, runTurnFlow, type TurnFlow } from "./flow";
import type { TurnRuntime } from "./loop-outside";

function recorded(
	runtime: TurnRuntime,
	states: StepState[],
	waits: (string[] | null)[] = [],
) {
	const calls: string[] = [];
	const flow: TurnFlow = {
		claim: async () => ({ kind: "run" }),
		runtime: async () => runtime,
		step: async (_turnId, step, resumeInput) => {
			calls.push(`step ${step}${resumeInput ? `: ${resumeInput}` : ""}`);
			const state = states[step] ?? "continue";
			return state === "waiting" ? { state, waiting: ["agent-1"] } : { state };
		},
		waited: async (_turnId, ids) => {
			calls.push(`waited ${ids.join(",")}`);
			return waits.shift() ?? null;
		},
		untilAgents: async () => {
			calls.push("until agents");
		},
		wake: async () => {
			calls.push("wake");
			return true;
		},
		start: async () => {
			calls.push("start");
			return true;
		},
		isSettled: async () => false,
		finish: async (_turnId, opts) => {
			calls.push(
				opts.error
					? `finish (${opts.error})`
					: opts.timedOut
						? "finish (timed out)"
						: "finish",
			);
			return { answer: "" };
		},
		untilFree: async () => {},
		untilSettled: async () => {
			calls.push("settled");
			return true;
		},
	};
	return { flow, calls };
}

describe("runTurnFlow", () => {
	test("a function turn runs its steps until one ends the turn, with no wake, start or wait", async () => {
		const { flow, calls } = recorded("function", [
			"continue",
			"continue",
			"done",
		]);
		await runTurnFlow("turn-1", flow);
		expect(calls).toEqual(["step 0", "step 1", "step 2", "finish"]);
	});

	test("a step that ended done after its reply tells the finish that the turn replied", async () => {
		const finished: unknown[] = [];
		const { flow } = recorded("function", []);
		await runTurnFlow("turn-1", {
			...flow,
			step: async () => ({ state: "done", replied: true }),
			finish: async (_turnId, opts) => {
				finished.push(opts);
				return { answer: "" };
			},
		});
		expect(finished).toEqual([
			{ timedOut: false, logged: true, replied: true },
		]);
	});

	test("a step that waits for helpers: the turn waits until each has a result, and the next step gets them", async () => {
		const { flow, calls } = recorded(
			"function",
			["waiting", "done"],
			[null, ["Rent is 1200."]],
		);
		await runTurnFlow("turn-1", flow);
		expect(calls).toEqual([
			"step 0",
			"waited agent-1",
			"until agents",
			"waited agent-1",
			`step 1: ${waitedInput(["Rent is 1200."])}`,
			"finish",
		]);
	});

	test("the Dev's files a step read go to the next step", async () => {
		const given: unknown[] = [];
		const files = [{ path: "AGENTS.md", content: "Track rent." }];
		const { flow } = recorded("function", []);
		flow.waited = async () => [];
		flow.step = async (_turnId, step, _resumeInput, from) => {
			given.push(from);
			return step === 0
				? { state: "waiting", files }
				: step === 1
					? { state: "continue", files }
					: { state: "done" };
		};
		await runTurnFlow("turn-1", flow);
		expect(given).toEqual([undefined, files, files]);
	});

	test("a function turn that never ends stops after its last step", async () => {
		const { flow, calls } = recorded("function", []);
		await runTurnFlow("turn-1", flow);
		expect(calls.filter((call) => call.startsWith("step"))).toHaveLength(
			MAX_STEPS,
		);
		expect(calls.at(-1)).toBe("finish (timed out)");
	});

	test("a step that throws on every attempt finishes the turn with its reason", async () => {
		const { flow, calls } = recorded("function", []);
		flow.step = async () => {
			throw new Error("down");
		};
		await runTurnFlow("turn-1", flow);
		expect(calls).toEqual(["finish (a step of it kept failing: down)"]);
	});

	test("a step past the turn's time limit ends the turn as timed out", async () => {
		const { flow, calls } = recorded("function", []);
		flow.step = async (_turnId, step) => {
			calls.push(`step ${step}`);
			return { state: "continue", timedOut: true };
		};
		await runTurnFlow("turn-1", flow);
		expect(calls).toEqual(["step 0", "finish (timed out)"]);
	});

	test("a turn waits for its helpers only as long as the turn has left", async () => {
		const { flow, calls } = recorded("function", [], [null, null, null]);
		flow.step = async (_turnId, step) => {
			calls.push(`step ${step}`);
			return { state: "waiting", waiting: ["agent-1"], leftMs: 1 };
		};
		await runTurnFlow("turn-1", flow);
		expect(calls).toEqual([
			"step 0",
			"waited agent-1",
			"until agents",
			"waited agent-1",
			"finish (timed out)",
		]);
	});

	test("a turn superseded while it waits for its helpers ends at its next check", async () => {
		const { flow, calls } = recorded("function", ["waiting"], [null, null]);
		flow.isSettled = async () => {
			calls.push("is settled");
			return true;
		};
		await runTurnFlow("turn-1", flow);
		expect(calls).toEqual([
			"step 0",
			"waited agent-1",
			"until agents",
			"is settled",
			"finish",
		]);
	});

	test("a box turn wakes, starts and waits for the runner as before", async () => {
		const { flow, calls } = recorded("box", []);
		await runTurnFlow("turn-1", flow);
		expect(calls).toEqual(["wake", "start", "settled", "finish"]);
	});
});
