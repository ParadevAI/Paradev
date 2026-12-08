import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { UserMessage } from "@superset/chat/protocol";
import { i18n } from "@superset/i18n";
import {
	expectNoSqueezedText,
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	LONG_PROMPT,
	prompt,
	UNBROKEN_PROMPT,
	withPaste,
} from "../../fixtures";
import { QueuedPromptRow } from "./QueuedPromptRow";

const withAttachment: UserMessage = {
	...prompt("q-attach", ""),
	content: [
		{ type: "text", text: "" },
		{
			type: "attachment",
			attachmentId: "att-1",
			name: "screenshot-of-the-settings-page.png",
			mimeType: "image/png",
		},
	],
};

const meta = {
	component: QueuedPromptRow,
	decorators: [
		(Story, { parameters }) => (
			<div
				className="rounded-t-2xl border bg-muted/40 p-1"
				data-testid="frame"
				role="listbox"
				style={{ width: parameters.paneWidth ?? 640 }}
			>
				<Story />
			</div>
		),
	],
	args: {
		rowKey: "queued:q1",
		tabbable: true,
		prompt: prompt("q1", "Also add a test for the empty state"),
		actionable: true,
		editing: false,
		onEdit: fn(),
		onEditEnd: fn(),
		onRemove: fn(),
		onSteer: fn(),
	},
} satisfies Meta<typeof QueuedPromptRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const READABLE_PROMPT_PX = 160;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const Actionable: Story = {
	tags: ["screenshot"],
	play: async ({ args, canvasElement }) => {
		const steer = within(canvasElement).getByRole("button", {
			name: (name) => name.startsWith(i18n._(msg({ message: "Steer" }))),
		});
		await expectReachableByTab(steer, 3);
		await userEvent.keyboard("{Enter}");
		await expect(args.onSteer).toHaveBeenCalledWith("q1");
	},
};

export const NotActionable: Story = { args: { actionable: false } };

export const Editing: Story = {
	args: { editing: true },
	play: async ({ args, canvasElement }) => {
		const box = within(canvasElement).getByRole("textbox", {
			name: i18n._(msg({ message: "Edit queued message" })),
		});
		await waitFor(() => expect(box).toHaveFocus());
		await userEvent.type(box, " and the error state{Enter}");
		await expect(args.onEditEnd).toHaveBeenCalledWith(
			"Also add a test for the empty state and the error state",
		);
	},
};

export const PastedText: Story = {
	args: {
		prompt: prompt("q1", withPaste("Fix this", "line one\nline two\nline 3")),
	},
};

export const OnlyAttachment: Story = { args: { prompt: withAttachment } };

export const LongText: Story = {
	args: { prompt: prompt("q1", LONG_PROMPT) },
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const UnbrokenText: Story = {
	args: { prompt: prompt("q1", UNBROKEN_PROMPT) },
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const EditingLongText: Story = {
	args: { editing: true, prompt: prompt("q1", LONG_PROMPT) },
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const Narrow: Story = {
	tags: ["screenshot"],
	parameters: { paneWidth: 320 },
	args: {
		prompt: prompt(
			"q1",
			withPaste(LONG_PROMPT, "line one\nline two\nline three"),
		),
	},
	play: async ({ canvasElement }) => {
		expectSoundLayout(frame(canvasElement));
		expectNoSqueezedText(frame(canvasElement), READABLE_PROMPT_PX);
		const row = within(canvasElement)
			.getByRole("option")
			.getBoundingClientRect();
		const steer = within(canvasElement)
			.getByRole("button", { name: i18n._(msg({ message: "Steer" })) })
			.getBoundingClientRect();
		await expect(steer.top).toBeGreaterThanOrEqual(row.top);
		await expect(steer.bottom).toBeLessThanOrEqual(row.top + 32);
		await expect(row.height).toBeLessThanOrEqual(32);
	},
};
