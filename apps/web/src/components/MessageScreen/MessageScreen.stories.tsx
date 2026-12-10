import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@superset/ui/button";
import { Pixel404 } from "@superset/ui/pixel-404";
import { expect, within } from "storybook/test";
import { MessageScreen } from "./MessageScreen";

const meta = {
	title: "Pages/Message screen",
	component: MessageScreen,
	args: {
		title: "Page not found",
		description: "The link may be wrong, or whatever was here has moved.",
	},
} satisfies Meta<typeof MessageScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotFound: Story = {
	args: {
		graphic: <Pixel404 className="max-w-[260px] text-foreground" />,
		action: (
			<Button asChild size="sm" variant="outline">
				<a href="/">Take me home</a>
			</Button>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Page not found" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "Take me home" }),
		).toBeVisible();
	},
};

export const TextOnly: Story = {
	args: {
		title: "This workspace was archived",
		description:
			"Ask the owner of Northwind Labs to restore it, or open another workspace.",
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("heading", {
				name: "This workspace was archived",
			}),
		).toBeVisible();
	},
};
