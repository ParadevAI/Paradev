import { afterEach, expect, test } from "bun:test";

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useHeldCloudSend } = await import("./useHeldCloudSend");

afterEach(cleanup);

test("switching organizations cancels a pending send even if the user switches back", () => {
	const { result, rerender } = renderHook(useHeldCloudSend, {
		initialProps: "first",
	});
	act(() =>
		result.current.setHeldSend({
			fromOnboarding: false,
			prompt: "private draft",
		}),
	);
	expect(result.current.heldSend?.prompt).toBe("private draft");
	rerender("second");
	expect(result.current.heldSend).toBeNull();
	rerender("first");
	expect(result.current.heldSend).toBeNull();
});

test("leaving Cloud cancels a send queued after onboarding", () => {
	const { result, rerender } = renderHook(useHeldCloudSend, {
		initialProps: "first" as string | null,
	});
	act(() =>
		result.current.setHeldSend({ fromOnboarding: true, prompt: "draft" }),
	);
	rerender(null);
	rerender("first");
	expect(result.current.heldSend).toBeNull();
});
