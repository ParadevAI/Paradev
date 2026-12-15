import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const alreadyRegistered = GlobalRegistrator.isRegistered;
if (!alreadyRegistered) GlobalRegistrator.register();
const { cleanup, renderHook, waitFor } = await import("@testing-library/react");
const { useAdvanceWhenMet } = await import("./useAdvanceWhenMet");

afterEach(cleanup);
afterAll(async () => {
	if (!alreadyRegistered) await GlobalRegistrator.unregister();
});

function render(met: boolean | undefined) {
	const onAdvance = mock(() => {});
	const hook = renderHook(
		(props: { met: boolean | undefined }) =>
			useAdvanceWhenMet({ met: props.met, delayMs: 5, onAdvance }),
		{ initialProps: { met } },
	);
	return { onAdvance, ...hook };
}

const pastTheDelay = () => new Promise((resolve) => setTimeout(resolve, 30));

test("advances once after the requirement is met while open", async () => {
	const { onAdvance, rerender } = render(undefined);
	rerender({ met: false });
	rerender({ met: true });
	await waitFor(() => expect(onAdvance).toHaveBeenCalledTimes(1));
	rerender({ met: true });
	await pastTheDelay();
	expect(onAdvance).toHaveBeenCalledTimes(1);
});

test("stays when the requirement was already met", async () => {
	const { onAdvance, rerender } = render(undefined);
	rerender({ met: true });
	await pastTheDelay();
	expect(onAdvance).not.toHaveBeenCalled();
});

test("does not advance after it closes", async () => {
	const { onAdvance, rerender, unmount } = render(false);
	rerender({ met: true });
	unmount();
	await pastTheDelay();
	expect(onAdvance).not.toHaveBeenCalled();
});
