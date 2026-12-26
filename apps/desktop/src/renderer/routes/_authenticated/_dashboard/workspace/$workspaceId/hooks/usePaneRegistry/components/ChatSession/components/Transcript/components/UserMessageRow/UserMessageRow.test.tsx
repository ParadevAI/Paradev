import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { withQuotedReplies } from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import {
	act,
	cleanup,
	fireEvent,
	render,
	waitFor,
} from "@testing-library/react";
import { ChatPaneActionsProvider } from "../../../../providers/ChatPaneActionsProvider";
import { elementsForChips } from "../../../../utils/messageElements";
import { copySourceText } from "../../utils/copySourceText";
import { UserMessageRow } from "./UserMessageRow";

function legacyPastedMessage(
	prompt: string,
	pastes: readonly string[],
): string {
	const blocks = pastes.map(
		(paste) =>
			`<pasted_text lines="${paste.split("\n").length}">\n${paste}\n</pasted_text>`,
	);
	return [prompt, ...blocks].filter(Boolean).join("\n\n");
}

const TYPED = "Why does the usage notice crash here?";
const LOG = [
	"TypeError: Cannot read properties of undefined (reading 'resetsAtMs')",
	...Array.from(
		{ length: 47 },
		(_, index) => `    at frame${index} (x.js:${index}:1)`,
	),
].join("\n");

const writeText = mock(async (_text: string) => {});
const originalClipboard = navigator.clipboard;

beforeEach(() => {
	writeText.mockClear();
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText },
	});
});

afterEach(() => {
	cleanup();
	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: originalClipboard,
	});
});

function message(text: string): UserMessage {
	return {
		id: "user-1",
		kind: "user_message",
		startedAtMs: 0,
		content: [{ type: "text", text }],
	};
}

function renderRow(text: string) {
	return render(
		<div data-testid="transcript" onCopy={copySourceText}>
			<UserMessageRow harness={undefined} item={message(text)} />
		</div>,
	);
}

test("a sent paste shows as a card beside the typed text, not in the bubble", () => {
	const view = renderRow(legacyPastedMessage(TYPED, [LOG]));

	expect(view.getByText(TYPED)).toBeTruthy();
	expect(
		view.getByText(
			"TypeError: Cannot read properties of undefined (reading 'resetsAtMs')",
		),
	).toBeTruthy();
	expect(view.getByText("48 lines")).toBeTruthy();
	expect(view.container.textContent).not.toContain("pasted_text");
	expect(view.container.textContent).not.toContain("frame46");
});

test("Show text opens the paste read-only and Hide text folds it", () => {
	const view = renderRow(legacyPastedMessage(TYPED, [LOG]));
	fireEvent.click(view.getByRole("button", { name: "Show text" }));

	const pre = view.container.querySelector("pre");
	expect(pre?.textContent).toBe(LOG);
	expect(
		view
			.getByRole("button", { name: "Hide text" })
			.getAttribute("aria-expanded"),
	).toBe("true");

	fireEvent.click(view.getByRole("button", { name: "Hide text" }));
	expect(view.container.querySelector("pre")).toBeNull();
});

test("Copy message gives the typed text and the paste, without the markup", async () => {
	const view = renderRow(legacyPastedMessage(TYPED, [LOG, "second\npaste"]));
	fireEvent.click(view.getByRole("button", { name: "Copy message" }));

	await waitFor(() => expect(writeText).toHaveBeenCalled());
	expect(writeText.mock.calls[0]?.[0]).toBe(
		`${TYPED}\n\n${LOG}\n\nsecond\npaste`,
	);
});

test("a selection across the card copies the paste it stands for", () => {
	const view = renderRow(legacyPastedMessage(TYPED, [LOG]));
	const transcript = view.getByTestId("transcript");
	const setData = mock((_type: string, _text: string) => {});

	window.getSelection()?.selectAllChildren(transcript);
	fireEvent.copy(transcript, { clipboardData: { setData } });

	const copied = setData.mock.calls[0]?.[1] ?? "";
	expect(copied).toContain(LOG);
	expect(copied).toContain(TYPED);
	expect(copied).not.toContain("Show text");
	expect(copied).not.toContain("48 lines");
});

test("a message that is only a paste has no empty bubble", () => {
	const view = renderRow(legacyPastedMessage("", [LOG]));

	expect(
		view.container.querySelectorAll("[data-pasted-text-card]"),
	).toHaveLength(1);
	expect(view.container.querySelector(".whitespace-pre-wrap")).toBeNull();
});

test("editing a message sends the new text in place of the old one", () => {
	const editMessage = mock((_itemId: string, _text: string) => {});
	const view = render(
		<ChatPaneActionsProvider
			editMessage={editMessage}
			editableMessageIds={new Set(["user-1"])}
		>
			<UserMessageRow harness={undefined} item={message(TYPED)} />
		</ChatPaneActionsProvider>,
	);
	fireEvent.click(view.getByRole("button", { name: "Edit message" }));
	const box = view.getByRole("textbox");
	fireEvent.change(box, { target: { value: "Why does it crash on reset?" } });
	fireEvent.keyDown(box, { key: "Enter" });

	expect(editMessage).toHaveBeenCalledWith(
		"user-1",
		"Why does it crash on reset?",
	);
	expect(view.queryByRole("textbox")).toBeNull();
});

function installTextLayout(initialHeight: number) {
	let height = initialHeight;
	const observed = new Map<object, () => void>();
	const originalObserver = globalThis.ResizeObserver;
	const originalHeight = Object.getOwnPropertyDescriptor(
		HTMLElement.prototype,
		"clientHeight",
	);
	const lineHeight = document.createElement("style");
	lineHeight.textContent = "[data-find-item] { line-height: 20px; }";
	document.head.append(lineHeight);
	Object.defineProperty(HTMLElement.prototype, "clientHeight", {
		configurable: true,
		get(this: HTMLElement) {
			return this.isConnected && this.matches("[data-find-item]") ? height : 0;
		},
	});
	Object.assign(globalThis, {
		ResizeObserver: class {
			constructor(private readonly callback: () => void) {}
			observe() {
				observed.set(this, this.callback);
			}
			unobserve() {}
			disconnect() {
				observed.delete(this);
			}
		},
	});
	const reportResizes = () =>
		act(() => {
			for (const callback of [...observed.values()]) callback();
		});
	return {
		reportResizes,
		resizeTo: (next: number) => {
			height = next;
			reportResizes();
		},
		restore: () => {
			lineHeight.remove();
			Object.assign(globalThis, { ResizeObserver: originalObserver });
			if (originalHeight)
				Object.defineProperty(
					HTMLElement.prototype,
					"clientHeight",
					originalHeight,
				);
		},
	};
}

test("the bubble shape follows the text height after Edit and Cancel", () => {
	const layout = installTextLayout(60);
	try {
		const view = render(
			<ChatPaneActionsProvider
				editMessage={() => {}}
				editableMessageIds={new Set(["user-1"])}
			>
				<UserMessageRow harness={undefined} item={message(TYPED)} />
			</ChatPaneActionsProvider>,
		);
		const bubbleClass = () =>
			view.container.querySelector("[data-find-item]")?.parentElement
				?.className;
		expect(bubbleClass()).toContain("rounded-xl");

		fireEvent.click(view.getByRole("button", { name: "Edit message" }));
		layout.reportResizes();
		fireEvent.click(view.getByRole("button", { name: "Cancel" }));
		expect(bubbleClass()).toContain("rounded-xl");

		layout.resizeTo(20);
		expect(bubbleClass()).toContain("rounded-full");
	} finally {
		cleanup();
		layout.restore();
	}
});

const QUOTE =
	"The cache key must include the source.\nOtherwise two kernels collide.";

function quotedMessage(typed: string): UserMessage {
	const text = withQuotedReplies([QUOTE], typed);
	return {
		...message(text),
		content: [
			{
				type: "text",
				text,
				elements: elementsForChips(
					typed,
					[{ label: "a.ts", serialized: "src/a.ts" }],
					text.slice(0, text.length - typed.length),
				),
			},
		],
	};
}

test("a quote shows above the bubble, and chips after it still line up", () => {
	const view = render(
		<UserMessageRow
			harness={undefined}
			item={quotedMessage("why src/a.ts?")}
		/>,
	);

	const quote = view.container.querySelector("[data-quoted-reply] p");
	expect(quote?.textContent).toBe(QUOTE);
	expect(view.container.textContent).not.toContain("quoted_reply");
	const chip = view.container.querySelector("[data-source-text]");
	expect(chip?.getAttribute("data-source-text")).toBe("src/a.ts");
});

test("Copy message gives the quote as a markdown quote ahead of the text", async () => {
	const view = renderRow(withQuotedReplies([QUOTE], TYPED));
	fireEvent.click(view.getByRole("button", { name: "Copy message" }));

	await waitFor(() => expect(writeText).toHaveBeenCalled());
	expect(writeText.mock.calls[0]?.[0]).toBe(
		`> The cache key must include the source.\n> Otherwise two kernels collide.\n\n${TYPED}`,
	);
});

test("editing a quoted message keeps its quote", () => {
	const editMessage = mock((_itemId: string, _text: string) => {});
	const view = render(
		<ChatPaneActionsProvider
			editMessage={editMessage}
			editableMessageIds={new Set(["user-1"])}
		>
			<UserMessageRow
				harness={undefined}
				item={message(withQuotedReplies([QUOTE], TYPED))}
			/>
		</ChatPaneActionsProvider>,
	);
	fireEvent.click(view.getByRole("button", { name: "Edit message" }));
	const box = view.getByRole("textbox");
	expect((box as HTMLTextAreaElement).value).toBe(TYPED);
	fireEvent.change(box, { target: { value: "And on reset?" } });
	fireEvent.keyDown(box, { key: "Enter" });

	expect(editMessage).toHaveBeenCalledWith(
		"user-1",
		withQuotedReplies([QUOTE], "And on reset?"),
	);
});

test("a message on its way says it is sending", () => {
	const sending = render(
		<UserMessageRow harness={undefined} item={message(TYPED)} pending />,
	);
	expect(sending.getByText("Sending")).toBeTruthy();
});

const AUTOMATION_PREFIX = [
	"<automation_trigger_info>",
	'{"automationId":"daily","triggerId":null,"triggerContext":{"schedule":{}}}',
	"</automation_trigger_info>",
	"<timestamp>Mon, 07 Dec 2026 12:00:00 GMT</timestamp>",
	"",
	"",
].join("\n");

test("copying an automation message gives just the prompt", async () => {
	const view = renderRow(AUTOMATION_PREFIX + TYPED);
	fireEvent.click(view.getByRole("button", { name: "Copy message" }));
	await waitFor(() => expect(writeText).toHaveBeenCalledWith(TYPED));
});

test("editing the prompt preserves the original automation context", () => {
	const editMessage = mock((_itemId: string, _text: string) => {});
	const view = render(
		<ChatPaneActionsProvider
			editMessage={editMessage}
			editableMessageIds={new Set(["user-1"])}
		>
			<UserMessageRow
				harness={undefined}
				item={message(AUTOMATION_PREFIX + TYPED)}
			/>
		</ChatPaneActionsProvider>,
	);
	fireEvent.click(view.getByRole("button", { name: "Edit message" }));
	const box = view.getByRole("textbox");
	expect((box as HTMLTextAreaElement).value).toBe(TYPED);
	fireEvent.change(box, { target: { value: "Review the fix." } });
	fireEvent.keyDown(box, { key: "Enter" });
	expect(editMessage).toHaveBeenCalledWith(
		"user-1",
		`${AUTOMATION_PREFIX}Review the fix.`,
	);
});
