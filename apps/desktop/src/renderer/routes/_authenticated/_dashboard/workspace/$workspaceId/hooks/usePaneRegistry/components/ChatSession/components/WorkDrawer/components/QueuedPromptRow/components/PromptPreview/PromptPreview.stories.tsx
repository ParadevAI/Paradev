import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { MULTI_LINE_PROMPT } from "../../../../fixtures";
import { PromptPreview } from "./PromptPreview";

const meta = {
	component: PromptPreview,
	args: {
		text: MULTI_LINE_PROMPT,
		children: MULTI_LINE_PROMPT,
		rowRef: { current: null },
	},
	render: function Row(args) {
		const rowRef = useRef<HTMLDivElement>(null);
		return (
			<div className="mt-40 flex w-96 pl-2 text-sm" ref={rowRef}>
				<PromptPreview {...args} rowRef={rowRef} />
			</div>
		);
	},
} satisfies Meta<typeof PromptPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Open: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByText(/^Before you open/));
		await waitFor(() =>
			expect(document.querySelector("[data-prompt-preview]")).toBeVisible(),
		);
	},
};
