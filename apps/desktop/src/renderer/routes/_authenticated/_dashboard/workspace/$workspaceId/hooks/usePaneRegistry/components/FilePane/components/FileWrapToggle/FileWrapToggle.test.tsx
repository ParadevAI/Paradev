import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { useFileEditorPreferencesStore } from "renderer/stores/file-editor-preferences";
import { FileWrapToggle } from "./FileWrapToggle";

beforeEach(() =>
	useFileEditorPreferencesStore.setState(
		useFileEditorPreferencesStore.getInitialState(),
	),
);
afterEach(cleanup);

test("lines do not wrap until the reader turns wrapping on", () => {
	const view = render(<FileWrapToggle />);
	const toggle = view.getByRole("button", { name: "Wrap lines" });
	expect(toggle.getAttribute("aria-pressed")).toBe("false");

	fireEvent.click(toggle);
	expect(toggle.getAttribute("aria-pressed")).toBe("true");
	expect(useFileEditorPreferencesStore.getState().wrapLines).toBe(true);
});

test("the wrap choice carries over to the next file", () => {
	const first = render(<FileWrapToggle />);
	fireEvent.click(first.getByRole("button", { name: "Wrap lines" }));
	first.unmount();

	const next = render(<FileWrapToggle />);
	expect(
		next
			.getByRole("button", { name: "Wrap lines" })
			.getAttribute("aria-pressed"),
	).toBe("true");
});
