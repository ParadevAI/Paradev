import type { Meta, StoryObj } from "@storybook/react-vite";
import { CONTINUE_PROMPT, continuePrompt } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { useState } from "react";
import {
	expectInsideBox,
	expectNoPageScroll,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";
import { useFailureRecovery } from "../SessionView/hooks/useFailureRecovery";
import { freezeNow } from "./components/ToolCallRow/fixtures";
import { TranscriptStage } from "./fixtureProviders";
import {
	AFTER,
	automationChat,
	automationListChat,
	BEFORE,
	emptyChat,
	everyKindChat,
	interruptedChat,
	longChat,
	multipartChat,
	outboxEntry,
	previousRepliesChat,
	resumedAutomationChat,
	shortChat,
	streamingChat,
	stressChat,
	thinkingChat,
} from "./fixtures";

const meta = {
	component: TranscriptStage,
	decorators: [
		(Story) => (
			<StoryRouter>
				<Story />
			</StoryRouter>
		),
	],
	args: { snapshot: shortChat().snapshot() },
} satisfies Meta<typeof TranscriptStage>;

export default meta;
type Story = StoryObj<typeof meta>;

function messages(canvasElement: HTMLElement) {
	return within(canvasElement).getByRole("region", { name: "Messages" });
}

/** Rows drawn as a card: a border on both sides. A closed `details` shows only its summary. */
function cardsIn(root: Element): Element[] {
	return Array.from(root.querySelectorAll("*")).filter((element) => {
		if (element.matches("details:not([open])")) return false;
		const style = getComputedStyle(element);
		return (
			Number.parseFloat(style.borderLeftWidth) > 0 &&
			Number.parseFloat(style.borderRightWidth) > 0 &&
			element.getBoundingClientRect().width > 0
		);
	});
}

async function expectCleanLayout(canvasElement: HTMLElement, lastText: RegExp) {
	const viewport = await waitFor(() => messages(canvasElement));
	await within(viewport).findByText(lastText);
	await waitFor(() => {
		for (const card of cardsIn(viewport)) expectInsideBox(card);
		expectNoSqueezedText(viewport);
	});
	expectNoPageScroll();
}

export const Empty: Story = {
	args: { snapshot: emptyChat().snapshot() },
};

const questionChat = emptyChat().turn();
questionChat.user("Prepare a walkthrough.");
questionChat.approval({
	title: "Which screenshots should I include?",
	form: {
		message: "Which screenshots should I include?",
		nonBlocking: true,
		fields: [{ id: "screens", input: "text" }],
	},
	status: "pending",
});
export const ReplyFromTranscript: Story = {
	args: { snapshot: questionChat.snapshot(), width: 400, height: 540 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const reply = await canvas.findByRole("button", { name: "Reply" });
		await expect(canvas.queryByRole("textbox")).toBeNull();
		await userEvent.click(reply);
		await expect(canvas.getAllByRole("textbox")).toHaveLength(1);
		await expect(
			canvas.getByRole("button", { name: /Which screenshots/ }),
		).toHaveAttribute("aria-expanded", "true");
	},
};

for (let i = 0; i < 12; i++) {
	questionChat.turn().user(`Revise section ${i + 1}.`);
	questionChat.agent("Updated the walkthrough.");
}

export const EarlierQuestion: Story = {
	args: { snapshot: questionChat.snapshot(), width: 400, height: 420 },
	play: async ({ canvasElement }) => {
		const viewport = await waitFor(() => messages(canvasElement));
		const reply = within(canvasElement).getByRole("button", {
			name: /Which screenshots/,
		});
		await waitFor(() => expect(viewport.scrollTop).toBeGreaterThan(100));
		const atEnd = () =>
			expect(
				viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight,
			).toBeLessThan(2);
		await waitFor(atEnd);
		await userEvent.click(reply);
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("textbox")).toBeVisible();
		await expect(canvas.queryByRole("dialog")).toBeNull();
		await waitFor(atEnd);
		await userEvent.keyboard("{Escape}");
		await expect(reply).toHaveAttribute("aria-expanded", "false");
	},
};

const UPDATED_CHAT = interruptedChat(continuePrompt("after_update"));

export const ResumedAfterUpdate: Story = {
	args: { snapshot: UPDATED_CHAT.snapshot(), width: 480, height: 360 },
	beforeEach: () => freezeNow(UPDATED_CHAT.later(5)),
	play: async ({ canvasElement }) => {
		const viewport = await waitFor(() => messages(canvasElement));
		const chat = within(viewport);
		await expect(await chat.findByText("Resumed after update")).toBeVisible();
		await expect(chat.queryByRole("button", { name: "Resume" })).toBeNull();
		await expect(viewport).not.toHaveTextContent(CONTINUE_PROMPT);
		await expectCleanLayout(canvasElement, /All 12 settings tests passed/);
	},
};

export const ResumeAfterClose: Story = {
	args: { snapshot: interruptedChat().snapshot(), width: 480, height: 360 },
	beforeEach: () => freezeNow(UPDATED_CHAT.later(5)),
	render: function ResumeAfterClose(args) {
		const [content, setContent] = useState<UserContent[]>();
		const { failureActions } = useFailureRecovery({
			blocked: false,
			configOptions: undefined,
			openModelPicker: fn(),
			setConfigOption: fn(async () => {}),
			sendPrompt: setContent,
		});
		return (
			<TranscriptStage
				{...args}
				continueTask={failureActions.continueTask}
				snapshot={content ? interruptedChat(content).snapshot() : args.snapshot}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const viewport = await waitFor(() => messages(canvasElement));
		const chat = within(viewport);
		await userEvent.click(await chat.findByRole("button", { name: "Resume" }));
		const resumed = await chat.findByText("Resumed");
		await expect(resumed).toBeVisible();
		const paused = chat.getByText("Paused when Paradev closed");
		expect(resumed.getBoundingClientRect().left).toBe(
			paused.getBoundingClientRect().left,
		);
		await expect(chat.queryByRole("button", { name: "Resume" })).toBeNull();
		await expect(viewport).not.toHaveTextContent(CONTINUE_PROMPT);
		await expectCleanLayout(canvasElement, /All 12 settings tests passed/);
	},
};

export const ScheduledReview: Story = {
	args: { snapshot: automationChat().snapshot(), width: 480 },
	play: async ({ canvasElement }) => {
		const viewport = await waitFor(() => messages(canvasElement));
		await within(viewport).findByText("Monday at 9 AM");
		expect(viewport).toHaveTextContent("incident-report.html");
		expect(viewport).not.toHaveTextContent(/genui|automation_id|\uE200/);
	},
};

const RESUMED_CHAT = resumedAutomationChat();

export const ResumedAutomation: Story = {
	args: { snapshot: RESUMED_CHAT.snapshot() },
	beforeEach: () => freezeNow(RESUMED_CHAT.later(5)),
	play: async ({ canvasElement }) => {
		const viewport = await waitFor(() => messages(canvasElement));
		await within(viewport).findByText(/weekly summary/);
		expect(viewport).not.toHaveTextContent(/genui|display_automation/);
	},
};

export const ScheduledTasks: Story = {
	args: { snapshot: automationListChat().snapshot() },
	play: async ({ canvasElement }) => {
		const viewport = await waitFor(() => messages(canvasElement));
		const link = await within(viewport).findByRole("link", {
			name: /chatgpt\.com\/tasks/,
		});
		expect(link).toHaveAttribute("href", "https://chatgpt.com/tasks");
		expect(viewport).not.toHaveTextContent(/genui|list_automations/);
	},
};

export const Short: Story = {
	play: async ({ canvasElement }) =>
		expectCleanLayout(canvasElement, /follows the system theme/),
};

const EVERY_KIND_ARGS = {
	snapshot: everyKindChat().snapshot(),
	outbox: [
		outboxEntry("Then tag a release.", "inflight", "outbox-sending"),
		outboxEntry("And write the changelog entry.", "queued", "outbox-queued"),
	],
	height: 2400,
};

export const EveryItemKind: Story = {
	args: EVERY_KIND_ARGS,
	play: async ({ canvasElement }) =>
		expectCleanLayout(canvasElement, /write the changelog entry/),
};

/**
 * Shows a bug at 320 px: the Deny button leaves the approval card. The
 * answered question also keeps only a 94 px answer column.
 */
export const EveryItemKindNarrow: Story = {
	args: { ...EVERY_KIND_ARGS, width: 320 },
};

export const EveryItemKindWide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The pane is as wide as the canvas, plus the frame padding",
		},
	},
	args: { ...EVERY_KIND_ARGS, width: 1240 },
	play: async ({ canvasElement }) =>
		expectCleanLayout(canvasElement, /write the changelog entry/),
};

export const PendingApprovalByKeyboard: Story = {
	args: EVERY_KIND_ARGS,
	play: async ({ canvasElement }) => {
		const allow = await within(canvasElement).findByRole("button", {
			name: "Run once",
		});
		allow.focus();
		await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
		await expect(
			within(canvasElement).getByRole("button", { name: "Allow for session" }),
		).toHaveFocus();
	},
};

/** The overlay steps through every image in the chat and gives focus back on close. */
export const ImageGallery: Story = {
	args: EVERY_KIND_ARGS,
	play: async ({ canvasElement }) => {
		const thumbnail = await within(canvasElement).findByRole("button", {
			name: "Preview settings-narrow.svg",
		});
		await userEvent.click(thumbnail);
		const body = within(document.body);
		const dialog = await body.findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(within(dialog).getByText("1 of 2")).toBeVisible();
		await userEvent.keyboard("{ArrowRight}");
		await waitFor(() =>
			expect(within(dialog).getByText("2 of 2")).toBeVisible(),
		);
		await userEvent.keyboard("{ArrowRight}");
		await waitFor(() =>
			expect(within(dialog).getByText("1 of 2")).toBeVisible(),
		);
		await userEvent.keyboard("{ArrowLeft}");
		await waitFor(() =>
			expect(within(dialog).getByText("2 of 2")).toBeVisible(),
		);
		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("button", {
					name: "Preview settings-wide.svg",
				}),
			).toHaveFocus(),
		);
	},
};

export const Streaming: Story = {
	args: { snapshot: streamingChat().snapshot() },
	play: async ({ canvasElement }) => {
		const text = await within(canvasElement).findByText(
			/reloads the store and/,
		);
		await waitFor(() => expect(text).toBeVisible());
		const reply = text.closest("[data-find-item]");
		if (!reply) throw new Error("reply not found");
		await waitFor(() =>
			expect(
				reply.className,
				"new blocks fade in while the reply streams",
			).toContain("animate-block-fade"),
		);
		await expectCleanLayout(canvasElement, /reloads the store and/);
	},
};

const THINKING_CHAT = thinkingChat();

/** The agent sends nothing while it thinks, so the working line says it. */
export const Thinking: Story = {
	args: { snapshot: THINKING_CHAT.snapshot() },
	beforeEach: () => freezeNow(THINKING_CHAT.later(117)),
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText(
			"Working for 3m 57s · Thinking for 1m 56s",
		);
	},
};

/** 520 items: only the newest rows mount, the older ones wait behind a spacer. */
export const LongChat: Story = {
	args: { snapshot: longChat().snapshot(), hasOlder: true },
	play: async ({ canvasElement }) => {
		const viewport = await waitFor(() => messages(canvasElement));
		await waitFor(() =>
			expect(within(viewport).getByText(/Step 130:/)).toBeVisible(),
		);
		expect(within(viewport).queryByText(/Step 1:/)).toBeNull();
		const spacer = viewport.querySelector<HTMLElement>(
			':scope > div[aria-hidden="true"]',
		);
		expect(spacer?.offsetHeight).toBeGreaterThan(0);
	},
};

/** Shows a bug: an unbroken path in a plan entry runs out of the plan card. */
export const StressText: Story = {
	args: { snapshot: stressChat().snapshot(), height: 2400 },
};

export const StressTextNarrow: Story = {
	args: { ...StressText.args, width: 320 },
};

export const CopyMultipartResponse: Story = {
	args: { snapshot: multipartChat().snapshot(), height: 680 },
	play: async ({ canvasElement }) => {
		const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		const canvas = within(canvasElement);
		const copy = await canvas.findByRole("button", { name: "Copy response" });
		await userEvent.click(copy);
		await waitFor(() =>
			expect(write).toHaveBeenCalledWith([BEFORE, AFTER, "Done."].join("\n\n")),
		);
		await expect(write).toHaveBeenCalledTimes(1);
	},
};

export const StreamingMultipartResponse: Story = {
	args: { snapshot: multipartChat("running").snapshot(), height: 680 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(/Checking the runner/);
		await expect(
			canvas.queryByRole("button", { name: /Copy (partial )?response/ }),
		).toBeNull();
		const code = canvas.getByRole("button", { name: "Copy code" });
		code.focus();
		await expect(code).toBeVisible();
	},
};

export const InterruptedMultipartResponse: Story = {
	args: { snapshot: multipartChat("interrupted").snapshot(), height: 680 },
	play: async ({ canvasElement }) => {
		const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		const canvas = within(canvasElement);
		const copy = await canvas.findByRole("button", {
			name: "Copy partial response",
		});
		await expect(
			canvas.queryByRole("button", { name: "Copy response" }),
		).toBeNull();
		await userEvent.click(copy);
		await waitFor(() =>
			expect(write).toHaveBeenCalledWith([BEFORE, AFTER].join("\n\n")),
		);
	},
};

export const PreviousResponses: Story = {
	args: { snapshot: previousRepliesChat().snapshot(), height: 600 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const replies = await canvas.findAllByRole("button", {
			name: "Copy response",
		});
		await expect(replies).toHaveLength(3);
		const [first, second, latest] = replies;
		await expect(latest).toBeVisible();
		const desktop = matchMedia(
			"(hover: hover) and (pointer: fine) and (not (any-pointer: coarse))",
		).matches;
		if (desktop) {
			await expect(first).not.toBeVisible();
			await expect(second).not.toBeVisible();
		} else {
			await expect(first).toBeVisible();
			await expect(second).toBeVisible();
		}
		first.focus();
		await expect(first).toBeVisible();
		await expect(latest).toBeVisible();
		if (desktop) await expect(second).not.toBeVisible();
	},
};

export const SideChatCopy: Story = {
	args: { snapshot: longChat(20).snapshot(), copiedPrompts: 19 },
	play: async ({ canvasElement }) => {
		const viewport = await waitFor(() => messages(canvasElement));
		const canvas = within(viewport);
		await canvas.findByText(/Step 20:/);
		expect(canvas.queryByText(/Step 19:/)).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Show messages" }),
		);
		await waitFor(() => {
			expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);
			expect(viewport.scrollTop).toBe(0);
			expect(canvas.getByText(/Step 1:/)).toBeVisible();
		});
		const nextFrames = () =>
			new Promise((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(resolve)),
			);
		const spacer = document.createElement("div");
		const growReply = async (height: string) => {
			spacer.style.height = height;
			viewport
				.querySelector("[data-message-id]")
				?.parentElement?.append(spacer);
			await nextFrames();
		};
		await growReply("300px");
		expect(viewport.scrollTop).toBe(0);
		viewport.scrollTop = viewport.scrollHeight;
		await nextFrames();
		await growReply("900px");
		expect(
			viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop,
		).toBeLessThan(24);
		spacer.remove();
	},
};
