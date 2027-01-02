import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { EditableTitle } from "./EditableTitle";

afterEach(cleanup);

test("keeps editing a title until IME composition finishes", () => {
	const onRename = mock(() => {});
	const { getByRole } = render(
		<EditableTitle
			label="Project name"
			maxLength={64}
			name="Original"
			onRename={onRename}
		/>,
	);
	const input = getByRole("textbox");
	act(() => input.focus());
	fireEvent.change(input, { target: { value: "日本語" } });

	expect(fireEvent.keyDown(input, { key: "Enter", isComposing: true })).toBe(
		true,
	);
	expect(onRename).not.toHaveBeenCalled();
	expect(fireEvent.keyDown(input, { key: "Escape", isComposing: true })).toBe(
		true,
	);
	expect((input as HTMLTextAreaElement).value).toBe("日本語");
	expect(fireEvent.keyDown(input, { key: "Enter", keyCode: 229 })).toBe(true);
	expect(onRename).not.toHaveBeenCalled();

	expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
	expect(onRename).toHaveBeenCalledWith("日本語");
});

test("Escape restores the title and blurs without saving the draft", async () => {
	const onRename = mock(() => {});
	const { getByRole } = render(
		<EditableTitle
			label="Project name"
			maxLength={64}
			name="Original"
			onRename={onRename}
		/>,
	);
	const input = getByRole("textbox") as HTMLTextAreaElement;
	act(() => input.focus());
	fireEvent.change(input, { target: { value: "Discard me" } });
	fireEvent.keyDown(input, { key: "Escape" });

	await act(async () => {
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
	});
	expect(input.value).toBe("Original");
	expect(document.activeElement).not.toBe(input);
	expect(onRename).not.toHaveBeenCalled();
});
