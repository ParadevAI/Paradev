import { expect, mock, test } from "bun:test";
import { OVERLAY_OPEN_CLASS } from "renderer/lib/overlayOpenClass";
import { useWorkspaceSubmitShortcut } from "./useWorkspaceSubmitShortcut";

const { renderHook } = await import("@testing-library/react");

test("the workspace shortcut leaves the draft alone while a dialog is open", () => {
	const submit = mock();
	const { unmount } = renderHook(() =>
		useWorkspaceSubmitShortcut(true, submit),
	);
	const press = () =>
		window.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Enter", metaKey: true }),
		);
	try {
		document.body.classList.add(OVERLAY_OPEN_CLASS);
		press();
		expect(submit).not.toHaveBeenCalled();
		document.body.classList.remove(OVERLAY_OPEN_CLASS);
		press();
		expect(submit).toHaveBeenCalledTimes(1);
	} finally {
		document.body.classList.remove(OVERLAY_OPEN_CLASS);
		unmount();
	}
});
