import { afterEach, expect, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { usePacedText } = await import("./usePacedText");

afterEach(cleanup);

test("reveals a burst in groups at most every 50 ms, then shows all of it", () => {
	const frames = new Map<number, FrameRequestCallback>();
	let id = 0;
	const realRaf = globalThis.requestAnimationFrame;
	const realCancel = globalThis.cancelAnimationFrame;
	globalThis.requestAnimationFrame = (callback) => {
		frames.set(++id, callback);
		return id;
	};
	globalThis.cancelAnimationFrame = (handle) => {
		frames.delete(handle);
	};
	try {
		let renders = 0;
		const words = Array.from({ length: 60 }, (_, i) => `w${i}`).join(" ");
		const { result, rerender } = renderHook(
			({ text }) => {
				renders++;
				return usePacedText(text, true);
			},
			{ initialProps: { text: "" } },
		);
		rerender({ text: `${words} ` });
		const before = renders;
		let now = performance.now();
		let frame = 0;
		for (; frame < 200 && frames.size > 0; frame++) {
			now += 16;
			const pending = [...frames.values()];
			frames.clear();
			act(() => {
				for (const callback of pending) callback(now);
			});
		}
		expect(result.current.text).toBe(`${words} `);
		expect(frame).toBeGreaterThan(10);
		expect(renders - before).toBeLessThanOrEqual(Math.ceil(frame / 3) + 1);
	} finally {
		globalThis.requestAnimationFrame = realRaf;
		globalThis.cancelAnimationFrame = realCancel;
	}
});
