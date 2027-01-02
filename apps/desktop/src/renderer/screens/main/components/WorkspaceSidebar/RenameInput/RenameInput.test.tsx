import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { RenameInput } from "./RenameInput";

afterEach(cleanup);

test("lets IME consume Enter and Escape without submitting or cancelling", () => {
	const onSubmit = mock(() => {});
	const onCancel = mock(() => {});
	const { getByRole } = render(
		<RenameInput
			aria-label="Workspace name"
			value="日本語"
			onChange={() => {}}
			onSubmit={onSubmit}
			onCancel={onCancel}
		/>,
	);
	const input = getByRole("textbox");
	expect(fireEvent.keyDown(input, { key: "Enter", isComposing: true })).toBe(
		true,
	);
	expect(fireEvent.keyDown(input, { key: "Escape", isComposing: true })).toBe(
		true,
	);
	expect(fireEvent.keyDown(input, { key: "Enter", keyCode: 229 })).toBe(true);
	expect(onSubmit).not.toHaveBeenCalled();
	expect(onCancel).not.toHaveBeenCalled();

	expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
	expect(onSubmit).toHaveBeenCalledTimes(1);
	expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(false);
	expect(onCancel).toHaveBeenCalledTimes(1);
});
