import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { DataSection } from "./DataSection";

const meta = {
	title: "Design/Data display section",
	component: DataSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DataSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("fix-auth-redirect", {
				selector: "td",
			}),
		).toBeVisible();
	},
};
