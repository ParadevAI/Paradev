import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { TextFormatType } from "lexical";

const alreadyRegistered = GlobalRegistrator.isRegistered;
if (!alreadyRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, fireEvent, render } = await import(
	"@testing-library/react"
);
const { IS_APPLE } = await import("@lexical/utils");
const {
	$getRoot,
	$getSelection,
	$isRangeSelection,
	getNearestEditorFromDOMNode,
} = await import("lexical");
const { PromptInput } = await import("../../PromptInput");

afterEach(cleanup);
afterAll(() => {
	if (!alreadyRegistered) GlobalRegistrator.unregister();
});

const SHORTCUTS: [key: string, format: TextFormatType][] = [
	["b", "bold"],
	["i", "italic"],
];

async function pressFormatShortcut(key: string, selection: "word" | "caret") {
	const view = render(
		<PromptInput
			commands={[]}
			draft={{ segments: [{ type: "text", text: "hello" }], attachments: [] }}
			mentionProviders={[]}
		/>,
	);
	const editable = view.container.querySelector(
		"[contenteditable]",
	) as HTMLElement;
	const editor = getNearestEditorFromDOMNode(editable);
	if (!editor) throw new Error("composer has no Lexical editor");
	const text = editable.querySelector("[data-lexical-text]")?.firstChild;
	if (!text) throw new Error("draft text did not load");
	await act(async () => {
		editable.focus();
		document
			.getSelection()
			?.setBaseAndExtent(text, selection === "word" ? 0 : 5, text, 5);
	});

	const reachedDocument: Event[] = [];
	const onDocumentKeyDown = (event: Event) => reachedDocument.push(event);
	const event = new KeyboardEvent("keydown", {
		key,
		code: `Key${key.toUpperCase()}`,
		...(IS_APPLE ? { metaKey: true } : { ctrlKey: true }),
		bubbles: true,
		cancelable: true,
	});
	document.addEventListener("keydown", onDocumentKeyDown);
	try {
		await act(async () => {
			editable.dispatchEvent(event);
		});
	} finally {
		document.removeEventListener("keydown", onDocumentKeyDown);
	}

	const formatted = (format: TextFormatType) =>
		editor.getEditorState().read(() => {
			const current = $getSelection();
			return (
				$getRoot()
					.getAllTextNodes()
					.some((node) => node.hasFormat(format)) ||
				($isRangeSelection(current) && current.hasFormat(format))
			);
		});
	return {
		event,
		reachedDocument: reachedDocument.includes(event),
		formatted,
	};
}

test.each(
	SHORTCUTS,
)("mod+%s formats selected text and keeps the key from app hotkeys", async (key, format) => {
	const result = await pressFormatShortcut(key, "word");
	expect(result.formatted(format)).toBe(true);
	expect(result.reachedDocument).toBe(false);
});

test.each(
	SHORTCUTS,
)("Ctrl+%s with a caret formats the next text and keeps the key from app hotkeys", async (key, format) => {
	expect(IS_APPLE).toBe(false);
	const result = await pressFormatShortcut(key, "caret");
	expect(result.formatted(format)).toBe(true);
	expect(result.reachedDocument).toBe(false);
});

test("one undo takes back a chip inserted right after typing", async () => {
	const { UNDO_COMMAND } = await import("lexical");
	const { createRef } = await import("react");
	const ref = createRef<import("../../types").PromptInputHandle>();
	const view = render(
		<PromptInput
			ref={ref}
			commands={[]}
			draft={{ segments: [{ type: "text", text: "use " }], attachments: [] }}
			mentionProviders={[]}
		/>,
	);
	const editable = view.container.querySelector(
		"[contenteditable]",
	) as HTMLElement;
	const editor = getNearestEditorFromDOMNode(editable);
	if (!editor) throw new Error("composer has no Lexical editor");
	await act(async () => {
		editor.update(() => $getRoot().selectEnd());
	});
	for (const char of "/find") {
		await act(async () => {
			editor.update(() => {
				const selection = $getSelection();
				if ($isRangeSelection(selection)) selection.insertText(char);
			});
		});
	}
	await act(async () => {
		editor.update(() => {
			const selection = $getSelection();
			if (!$isRangeSelection(selection)) return;
			const node = selection.anchor.getNode();
			node.setTextContent("use ");
			node.selectEnd();
		});
		ref.current?.insertChip({
			label: "Find skills",
			serialized: "$find-skills",
		});
	});
	await act(async () => {
		editor.dispatchCommand(UNDO_COMMAND, undefined);
	});
	expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toBe(
		"use /find",
	);
});

test.each([
	["Use /zzzz", false],
	["Use /cod", true],
])("ArrowUp after %j is taken by the menu only when a command matches", async (typed, taken) => {
	const { KEY_ARROW_UP_COMMAND } = await import("lexical");
	const view = render(
		<PromptInput
			commands={[
				{
					id: "code-review",
					title: "/code-review",
					inline: true,
					onSelect: () => {},
				},
			]}
			mentionProviders={[]}
		/>,
	);
	const editable = view.container.querySelector(
		"[contenteditable]",
	) as HTMLElement;
	const editor = getNearestEditorFromDOMNode(editable);
	if (!editor) throw new Error("composer has no Lexical editor");
	await act(async () => {
		editable.focus();
		editor.update(() => $getRoot().selectEnd());
	});
	for (const char of typed) {
		await act(async () => {
			editor.update(() => {
				const selection = $getSelection();
				if ($isRangeSelection(selection)) selection.insertText(char);
			});
		});
	}
	const event = new KeyboardEvent("keydown", {
		key: "ArrowUp",
		cancelable: true,
	});
	let handled = false;
	await act(async () => {
		handled = editor.dispatchCommand(KEY_ARROW_UP_COMMAND, event);
	});
	expect(handled).toBe(taken);
});

test("send waits while an attached file is still uploading", () => {
	const file = new File(["x"], "shot.png", { type: "image/png" });
	const onSubmit = mock(() => {});
	const props = {
		commands: [],
		mentionProviders: [],
		draft: { segments: [], attachments: [{ id: "a", file }] },
		onSubmit,
	};
	const view = render(<PromptInput {...props} uploading={new Set([file])} />);
	const send = () => view.getByRole("button", { name: "Send message" });
	expect(send()).toHaveProperty("disabled", true);
	expect(send().querySelector('[data-slot="spinning-icon"]')).toBeNull();
	expect(view.getByRole("status").textContent).toBe("Uploading…");
	fireEvent.click(send());
	expect(onSubmit).not.toHaveBeenCalled();

	view.rerender(<PromptInput {...props} uploading={new Set()} />);
	expect(send()).toHaveProperty("disabled", false);
	expect(view.getByRole("status").textContent).toBe("");
	fireEvent.click(send());
	expect(onSubmit).toHaveBeenCalledTimes(1);
});

test("⌘↩ on an empty composer asks to steer the queue, and plain Enter does not", async () => {
	const { KEY_ENTER_COMMAND } = await import("lexical");
	const onSubmit = mock(() => {});
	const onEmptyModifierSubmit = mock(() => {});
	const view = render(
		<PromptInput
			commands={[]}
			mentionProviders={[]}
			onSubmit={onSubmit}
			onEmptyModifierSubmit={onEmptyModifierSubmit}
		/>,
	);
	const editable = view.container.querySelector(
		"[contenteditable]",
	) as HTMLElement;
	const editor = getNearestEditorFromDOMNode(editable);
	if (!editor) throw new Error("composer has no Lexical editor");
	const press = (init: KeyboardEventInit) =>
		act(async () => {
			editor.dispatchCommand(
				KEY_ENTER_COMMAND,
				new KeyboardEvent("keydown", {
					key: "Enter",
					cancelable: true,
					...init,
				}),
			);
		});
	await press({});
	expect(onEmptyModifierSubmit).not.toHaveBeenCalled();
	await press({ metaKey: true });
	expect(onEmptyModifierSubmit).toHaveBeenCalledTimes(1);
	expect(onSubmit).not.toHaveBeenCalled();
});

test("Tab accepts an idle suggestion into the draft without sending", async () => {
	const accepted = mock(() => {});
	const changed = mock(() => {});
	const submitted = mock(() => {});
	const view = render(
		<PromptInput
			commands={[]}
			mentionProviders={[]}
			suggestion="Review the changes"
			onSuggestionAccept={accepted}
			onDraftChange={changed}
			onSubmit={submitted}
		/>,
	);
	const editable = view.container.querySelector(
		"[contenteditable]",
	) as HTMLElement;
	expect(view.getByText("Tab", { selector: "kbd" })).toBeTruthy();
	await act(async () => {
		editable.focus();
		fireEvent.keyDown(editable, { key: "Tab", code: "Tab" });
	});
	expect(editable.textContent).toContain("Review the changes");
	expect(accepted).toHaveBeenCalledTimes(1);
	expect(changed).toHaveBeenCalled();
	expect(submitted).not.toHaveBeenCalled();
});

test("Escape dismisses an idle suggestion and modified Tab does not accept it", async () => {
	const accepted = mock(() => {});
	const dismissed = mock(() => {});
	const view = render(
		<PromptInput
			commands={[]}
			mentionProviders={[]}
			suggestion="Review the changes"
			onSuggestionAccept={accepted}
			onSuggestionDismiss={dismissed}
		/>,
	);
	const editable = view.container.querySelector(
		"[contenteditable]",
	) as HTMLElement;
	await act(async () => {
		editable.focus();
		fireEvent.keyDown(editable, { key: "Tab", code: "Tab", shiftKey: true });
	});
	expect(accepted).not.toHaveBeenCalled();
	await act(async () => {
		fireEvent.keyDown(editable, { key: "Escape", code: "Escape" });
	});
	expect(dismissed).toHaveBeenCalledTimes(1);
	expect(view.queryByText("Tab", { selector: "kbd" })).toBeNull();
});
