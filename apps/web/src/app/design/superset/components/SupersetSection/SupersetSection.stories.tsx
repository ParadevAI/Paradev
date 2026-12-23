import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { SupersetSection } from "./SupersetSection";

const meta = {
	title: "Design/Paradev originals section",
	component: SupersetSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SupersetSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Paradev Dark")).toBeVisible();
	},
};

export const ImperativeAlert: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Trigger alert()" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByRole("dialog", { name: "Discard changes?" }),
			).toBeVisible(),
		);
	},
};
