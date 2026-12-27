import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { offlineHost } from "../ChatSession/components/Transcript/components/TurnGroupSection/components/TurnChangesCard/storyOfflineHost";
import { AgentCommentComposer } from "./AgentCommentComposer";

const meta = {
	component: AgentCommentComposer,
	decorators: [offlineHost],
	args: {
		workspaceId: "workspace",
		contextLabel: "Lines 3–7",
		comment: "",
		targetValue: undefined,
		onTargetChange: fn(),
		submitting: false,
		onCommentChange: fn(),
		onCancel: fn(),
		onSubmit: fn(),
	},
} satisfies Meta<typeof AgentCommentComposer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const RestoredDraft: Story = {
	args: { comment: "Can this request finish after the pane closes?" },
	play: async ({ canvasElement, args }) => {
		const field = within(canvasElement).getByRole("textbox");
		await expect(field).toHaveFocus();
		await userEvent.keyboard("!");
		await expect(args.onCommentChange).toHaveBeenCalledWith(
			`${args.comment}!`,
			null,
		);
		await userEvent.keyboard("{Escape}");
		await expect(args.onCancel).toHaveBeenCalledOnce();
	},
};

export const Sending: Story = {
	args: { ...RestoredDraft.args, submitting: true },
	play: async ({ canvasElement, args }) => {
		const field = within(canvasElement).getByRole("textbox");
		await userEvent.type(field, " Another question");
		await expect(args.onCommentChange).not.toHaveBeenCalled();
	},
};
