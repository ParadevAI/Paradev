import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	CONTINUE_AFTER_UPDATE_PROMPT,
	CONTINUE_PROMPT,
} from "@superset/chat/core";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	expectContentInside,
	expectMinWidth,
	expectNoPageScroll,
	freezeStoryTime,
	IMAGE_HOST,
	MessageRowStoryHost,
	NARROW_PANE_PX,
	Pane,
	type PaneActions,
	STORY_WORKSPACE_ID,
	storyPane,
	tabTo,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import {
	attachmentPart,
	attachmentTag,
	COMMANDS,
	LONG_TEXT,
	LONG_WORD,
	MARKDOWN_TEXT,
	PR_URL,
	pasted,
	quoted,
	SHORT_TEXT,
	STACK_TRACE,
	userMessage,
	WORKSPACE_URL,
} from "./fixtures";
import { UserMessageRow } from "./UserMessageRow";

const EDITABLE: PaneActions = {
	workspaceId: STORY_WORKSPACE_ID,
	editMessage: fn(),
	editableMessageIds: new Set(["user-1"]),
};

const meta = {
	component: UserMessageRow,
	args: { item: userMessage(SHORT_TEXT), harness: "claude-code" },
	beforeEach: freezeStoryTime,
	decorators: [
		(Story, { parameters }) => (
			<MessageRowStoryHost
				actions={parameters.paneActions ?? { workspaceId: STORY_WORKSPACE_ID }}
				answers={IMAGE_HOST}
			>
				<Pane width={parameters.paneWidth ?? 640}>
					<Story />
				</Pane>
			</MessageRowStoryHost>
		),
	],
} satisfies Meta<typeof UserMessageRow>;

export default meta;
type Story = StoryObj<typeof meta>;

function bubble(canvasElement: HTMLElement): HTMLElement {
	const text = storyPane(canvasElement).querySelector("[data-find-item]");
	if (!text?.parentElement) throw new Error("No message bubble");
	return text.parentElement;
}

/** One line: a pill. Copy and the time are reached by keyboard. */
export const OneLine: Story = {
	tags: ["screenshot"],
	play: async ({ canvasElement }) => {
		await tabTo(
			within(canvasElement).getByRole("button", { name: "Copy message" }),
		);
	},
};

export const LongTextNarrow: Story = {
	tags: ["screenshot"],
	args: { item: userMessage(LONG_TEXT) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectMinWidth(bubble(canvasElement), 200);
		expectNoPageScroll();
	},
};

export const LongTextWide: Story = {
	args: { item: userMessage(LONG_TEXT) },
	parameters: { paneWidth: WIDE_PANE_PX },
};

export const LongWordNarrow: Story = {
	args: { item: userMessage(LONG_WORD) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const Markdown: Story = { args: { item: userMessage(MARKDOWN_TEXT) } };

/** A link to a pull request and to a workspace show as chips. */
export const LinkChips: Story = {
	args: {
		item: userMessage(`Compare ${PR_URL} with the work in ${WORKSPACE_URL}`),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("acme/storefront#1287")).toBeVisible();
		await expect(canvas.getByText("checkout-redesign")).toBeVisible();
	},
};

/** A command the agent offers is drawn as a chip. */
export const SlashCommand: Story = {
	args: {
		item: userMessage("/review the checkout changes"),
		commands: COMMANDS,
	},
};

/** From a parent agent: its name over the bubble. */
export const WithSender: Story = { args: { sender: "Orchestrator" } };

export const Editable: Story = { parameters: { paneActions: EDITABLE } };

export const Editing: Story = {
	parameters: { paneActions: EDITABLE },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Edit message" }),
		);
		await expect(within(canvasElement).getByRole("textbox")).toHaveFocus();
	},
};

export const EditingLongTextNarrow: Story = {
	args: { item: userMessage(LONG_TEXT) },
	parameters: { paneActions: EDITABLE, paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Edit message" }),
		);
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const Sending: Story = {
	args: {
		pending: true,
	},
};

export const ResumedAfterUpdate: Story = {
	args: { item: userMessage(CONTINUE_AFTER_UPDATE_PROMPT) },
	parameters: { paneActions: EDITABLE, paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Resumed after update")).toBeVisible();
		await expect(canvasElement).not.toHaveTextContent(
			CONTINUE_AFTER_UPDATE_PROMPT,
		);
		await expect(canvas.queryByRole("button")).toBeNull();
		expectContentInside(storyPane(canvasElement));
	},
};

export const Resumed: Story = {
	args: { item: userMessage(CONTINUE_PROMPT) },
};

export const Continuing: Story = {
	args: { item: userMessage(CONTINUE_PROMPT), pending: true },
};

/** An injected harness block shows as one quiet line. */
export const Bookkeeping: Story = {
	args: {
		item: userMessage(
			"<system-reminder>\nThe user opened a new file.\n</system-reminder>",
		),
	},
};

export const PastedText: Story = {
	args: { item: userMessage(`Why does this fail?\n\n${pasted(STACK_TRACE)}`) },
};

export const PastedTextOnly: Story = {
	args: { item: userMessage(pasted(STACK_TRACE)) },
};

export const QuotedReply: Story = {
	args: {
		item: userMessage(
			`${quoted("The submit handler reads the value from a ref that is only updated on blur.")}\n\nCan you show me where that ref is set?`,
		),
	},
};

/** The quote with an unbroken path wraps inside the pane. */
export const ManyQuotesNarrow: Story = {
	args: {
		item: userMessage(
			`${[LONG_TEXT, LONG_WORD, SHORT_TEXT].map(quoted).join("\n\n")}\n\nAll three of these.`,
		),
	},
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		for (const quote of pane.querySelectorAll("[data-quoted-reply]")) {
			expectSoundLayout(quote, pane);
			expectMinWidth(quote, 120);
		}
	},
};

export const ImageAttachments: Story = {
	args: {
		item: userMessage(
			`${attachmentTag("checkout.png", "image/svg+xml")}${attachmentTag("diagram.png", "image/svg+xml")}This is how it looks now.`,
		),
	},
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("button", {
			name: "Preview diagram.png",
		});
	},
};

export const AttachmentParts: Story = {
	args: {
		item: userMessage("These are from my phone.", [
			attachmentPart("receipt.png", "image/png"),
			attachmentPart("order-export.csv", "text/csv"),
		]),
	},
};

export const ManyFilesNarrow: Story = {
	args: {
		item: userMessage(
			`${Array.from({ length: 7 }, (_, index) => attachmentTag(`invoice-${index + 1}-with-a-long-file-name-from-accounting.pdf`, "application/pdf")).join("")}Totals do not match.`,
		),
	},
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

/** Only an image: no bubble and no copy button. */
export const ImageOnly: Story = {
	args: {
		item: userMessage(attachmentTag("checkout.png", "image/svg+xml")),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", { name: "Copy message" }),
		).toBeNull();
	},
};

export const Everything: Story = {
	args: {
		sender: "Orchestrator",
		item: userMessage(
			`${quoted("The submit handler reads a stale ref.")}\n\n${attachmentTag("checkout.png", "image/svg+xml")}${attachmentTag("notes.md", "text/markdown")}Fix it like ${PR_URL} did.\n\n${pasted(STACK_TRACE)}`,
		),
	},
	parameters: { paneWidth: WIDE_PANE_PX },
};

const AUTOMATION_ID = "c6986638-4376-458f-a0fb-43a9b4699ea8";
const AUTOMATION_NAME = "Review checkout changes on every pull request";

export const Automation: Story = {
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider
				answers={{
					"automation.listOrgRuns": (input) => {
						if (
							(input as { automationId: string }).automationId !== AUTOMATION_ID
						)
							throw new Error("Unknown automation");
						return {
							runs: [
								{ chatSessionId: "morning", automationName: AUTOMATION_NAME },
							],
						};
					},
				}}
			>
				<Story />
			</StoryCloudTrpcProvider>
		),
	],
	args: {
		item: userMessage(
			[
				"<automation_trigger_info>",
				JSON.stringify(
					{
						automationId: AUTOMATION_ID,
						triggerId: "pr-opened",
						triggerContext: { github: { url: PR_URL, title: LONG_WORD } },
					},
					null,
					2,
				),
				"</automation_trigger_info>",
				"<timestamp>Mon, 07 Dec 2026 12:00:00 GMT</timestamp>",
				"",
				"Review this pull request.",
			].join("\n"),
		),
	},
	parameters: {
		paneWidth: NARROW_PANE_PX,
		paneActions: { workspaceId: STORY_WORKSPACE_ID, sessionId: "morning" },
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvasElement).not.toHaveTextContent(
			/automationId|<timestamp>/,
		);
		await expect(canvas.getByText("Review this pull request.")).toBeVisible();
		const trigger = await canvas.findByRole("button", {
			name: `Automation ${AUTOMATION_NAME}`,
		});
		expectContentInside(storyPane(canvasElement));
		await userEvent.click(trigger);
		await expect(canvas.getByText(/automationId/)).toBeVisible();
		expectNoPageScroll();
	},
};
