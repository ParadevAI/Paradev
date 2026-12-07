import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { ProductDemo } from "./ProductDemo";

const meta = {
	title: "Download/Product demo",
	component: ProductDemo,
	decorators: [
		(Story) => (
			<div className="max-w-3xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ProductDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

const layers = (root: HTMLElement) => ({
	canvases: () => root.querySelectorAll("canvas").length,
	playing: () =>
		[...root.querySelectorAll("video")]
			.filter((video) => !video.paused)
			.map((video) => video.getAttribute("src")),
});

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const { canvases } = layers(canvasElement);
		await expect(canvases()).toBe(1);
	},
};

export const SwitchTwiceQuickly: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const { canvases, playing } = layers(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Create Parallel Branches" }),
		);
		fireEvent.click(canvas.getByRole("button", { name: "See Changes" }));
		await waitFor(() => expect(canvases()).toBe(3));
		await waitFor(() => expect(canvases()).toBe(1));
		await waitFor(() => expect(playing()).toEqual(["/hero/changes.mp4"]));
	},
};
