import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { StoryEditor } from "../../storyEditor";
import { LinkButton } from "./LinkButton";

const meta = {
	title: "Chat/LinkButton",
	component: LinkButton,
	decorators: [
		(Story) => (
			<div className="bg-background p-4 pt-24">
				<StoryEditor label="Message" text="the backoff notes">
					<div className="px-2 pt-2">
						<Story />
					</div>
				</StoryEditor>
			</div>
		),
	],
	args: { active: false },
} satisfies Meta<typeof LinkButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const OnALink: Story = {
	args: { active: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Remove link" }),
		).toHaveAttribute("aria-pressed", "true");
	},
};

export const LinkTheSelection: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.tripleClick(canvas.getByText("the backoff notes"));
		await userEvent.click(canvas.getByRole("button", { name: "Link" }));
		const input = await within(document.body).findByPlaceholderText(
			"Paste a link",
		);
		await waitFor(() => expect(input).toHaveFocus());
		await userEvent.type(input, "docs.example.com/relay{Enter}");
		await waitFor(() =>
			expect(
				canvas.getByRole("link", { name: "the backoff notes" }),
			).toHaveAttribute("href", "https://docs.example.com/relay"),
		);
	},
};

export const EmptyLinkDoesNothing: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.tripleClick(canvas.getByText("the backoff notes"));
		await userEvent.click(canvas.getByRole("button", { name: "Link" }));
		const input = await within(document.body).findByPlaceholderText(
			"Paste a link",
		);
		await waitFor(() => expect(input).toHaveFocus());
		await userEvent.keyboard("{Enter}");
		await expect(canvas.queryByRole("link")).toBeNull();
	},
};
