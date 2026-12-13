import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { ShowcaseNav } from "./ShowcaseNav";

const meta = {
	title: "Design/Showcase nav",
	component: ShowcaseNav,
	args: {
		items: [
			{ id: "actions", index: "01", title: "Actions" },
			{ id: "inputs", index: "02", title: "Inputs" },
			{ id: "overlays", index: "03", title: "Overlays" },
			{ id: "menus", index: "04", title: "Menus" },
			{ id: "feedback", index: "05", title: "Feedback" },
			{ id: "navigation", index: "06", title: "Navigation" },
			{ id: "data", index: "07", title: "Data display" },
			{ id: "layout", index: "08", title: "Layout" },
		],
	},
	decorators: [
		(Story) => (
			<div className="grid grid-cols-[11rem_1fr] p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ShowcaseNav>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("link", { name: /Actions/ })).toHaveClass(
			"border-foreground",
		);
		await expect(canvas.getByRole("link", { name: /Layout/ })).toHaveClass(
			"border-transparent",
		);
	},
};
