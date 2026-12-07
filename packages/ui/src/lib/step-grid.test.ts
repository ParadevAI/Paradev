import { describe, expect, test } from "bun:test";
import { createStepGrid, STEP_GRID_MS } from "./step-grid";

const FRAME = STEP_GRID_MS / 2;
const stepPhase = (start: number) =>
	(((start % STEP_GRID_MS) + STEP_GRID_MS) % STEP_GRID_MS) % FRAME;

function setup(phase: number) {
	let time = 5000 * FRAME + phase;
	const grid = createStepGrid(() => time);
	return {
		start: (animation: { animationName: string }) =>
			grid.onStart({
				target: { getAnimations: () => [animation] } as never,
				animationName: animation.animationName,
			}),
		frameAt: (nextPhase: number) => {
			time = 5000 * FRAME + nextPhase;
			grid.onIteration();
		},
	};
}

const sweep = (startTime: number | null) => ({
	animationName: "sweep",
	startTime,
});

describe("createStepGrid", () => {
	test("puts step changes half a frame away from the frames", () => {
		const animation = sweep(1000);
		setup(2).start(animation);
		expect(stepPhase(animation.startTime as number)).toBeCloseTo(2 + FRAME / 2);
	});

	test("aligns every started animation to one grid", () => {
		const grid = setup(2);
		const first = sweep(1000);
		const later = sweep(1234.5);
		grid.start(first);
		grid.start(later);
		expect(
			((later.startTime as number) - (first.startTime as number)) %
				STEP_GRID_MS,
		).toBeCloseTo(0);
	});

	test("averages frame jitter from iterations", () => {
		const grid = setup(2);
		for (let i = 0; i < 40; i++) grid.frameAt(i % 2 ? 1 : 3);
		const animation = sweep(1000);
		grid.start(animation);
		expect(stepPhase(animation.startTime as number)).toBeCloseTo(
			2 + FRAME / 2,
			0,
		);
	});

	test("starts a later animation on a grid that followed the frames", () => {
		const grid = setup(2);
		for (let i = 0; i < 60; i++) grid.frameAt(5);
		const animation = sweep(1000);
		grid.start(animation);
		expect(stepPhase(animation.startTime as number)).toBeCloseTo(
			(5 + FRAME / 2) % FRAME,
			0,
		);
	});

	test("leaves a pending start alone", () => {
		const pending = sweep(null);
		setup(2).start(pending);
		expect(pending.startTime).toBeNull();
	});

	test("aligns only the animation that started", () => {
		const started = { animationName: "sweep", startTime: 1000 };
		const other = { animationName: "spin", startTime: 1000 };
		createStepGrid(() => 2).onStart({
			target: { getAnimations: () => [started, other] } as never,
			animationName: "sweep",
		});
		expect(started.startTime).not.toBe(1000);
		expect(other.startTime).toBe(1000);
	});

	test("gives animations that start in one frame the same start", () => {
		const grid = setup(2);
		for (let i = 0; i < 40; i++) grid.frameAt(i % 2 ? 1 : 3);
		grid.frameAt(6);
		const window = { animationName: "shimmer-window", startTime: 1000 };
		const text = { animationName: "shimmer-text", startTime: 1000 };
		grid.start(window);
		grid.start(text);
		expect(text.startTime).toBe(window.startTime);
	});
});
