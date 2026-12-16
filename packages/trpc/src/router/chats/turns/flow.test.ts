import { describe, expect, test } from "bun:test";
import type { StepState } from "@superset/dev-runtime/runTurnStep";
import { MAX_STEPS, runTurnFlow, type TurnFlow } from "./flow";
import type { TurnRuntime } from "./loop-outside";

function recorded(runtime: TurnRuntime, states: StepState[]) {
	const calls: string[] = [];
	const flow: TurnFlow = {
		claim: async () => ({ kind: "run" }),
		runtime: async () => runtime,
		step: async (_turnId, step) => {
			calls.push(`step ${step}`);
			return states[step] ?? "continue";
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

	test("a function turn that never ends stops after its last step", async () => {
		const { flow, calls } = recorded("function", []);
		await runTurnFlow("turn-1", flow);
		expect(calls.filter((call) => call.startsWith("step"))).toHaveLength(
			MAX_STEPS,
		);
		expect(calls.at(-1)).toBe("finish (timed out)");
	});

	test("a step that throws on every attempt finishes the turn with an error", async () => {
		const { flow, calls } = recorded("function", []);
		flow.step = async () => {
			throw new Error("down");
		};
		await runTurnFlow("turn-1", flow);
		expect(calls).toEqual(["finish (a step of it kept failing)"]);
	});

	test("a box turn wakes, starts and waits for the runner as before", async () => {
		const { flow, calls } = recorded("box", []);
		await runTurnFlow("turn-1", flow);
		expect(calls).toEqual(["wake", "start", "settled", "finish"]);
	});
});
