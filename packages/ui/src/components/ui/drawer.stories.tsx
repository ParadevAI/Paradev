import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button } from "./button";
import {
	Drawer,
	DrawerClose,
	DrawerContent,
	DrawerDescription,
	DrawerFooter,
	DrawerHeader,
	DrawerTitle,
	DrawerTrigger,
} from "./drawer";

interface ReviewDrawerProps {
	direction?: "top" | "bottom" | "left" | "right";
	defaultOpen?: boolean;
}

function ReviewDrawer(props: ReviewDrawerProps) {
	return (
		<Drawer {...props}>
			<DrawerTrigger asChild>
				<Button variant="outline">Review changes</Button>
			</DrawerTrigger>
			<DrawerContent>
				<DrawerHeader>
					<DrawerTitle>Review changes</DrawerTitle>
					<DrawerDescription>
						The agent changed 3 files in fix/terminal-resize.
					</DrawerDescription>
				</DrawerHeader>
				<ul className="px-4 font-mono text-xs">
					<li className="flex justify-between py-1">
						<span>src/terminal/resize.ts</span>
						<span className="text-muted-foreground">+42 -17</span>
					</li>
					<li className="flex justify-between py-1">
						<span>src/terminal/resize.test.ts</span>
						<span className="text-muted-foreground">+58 -0</span>
					</li>
					<li className="flex justify-between py-1">
						<span>src/terminal/index.ts</span>
						<span className="text-muted-foreground">+1 -1</span>
					</li>
				</ul>
				<DrawerFooter>
					<Button>Create pull request</Button>
					<DrawerClose asChild>
						<Button variant="outline">Close</Button>
					</DrawerClose>
				</DrawerFooter>
			</DrawerContent>
		</Drawer>
	);
}

const meta = {
	title: "UI/Drawer",
	component: ReviewDrawer,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ReviewDrawer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Bottom: Story = { args: { defaultOpen: true } };

export const Top: Story = { args: { defaultOpen: true, direction: "top" } };

export const Right: Story = { args: { defaultOpen: true, direction: "right" } };

export const Left: Story = { args: { defaultOpen: true, direction: "left" } };

export const OpensFromTrigger: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Review changes" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("dialog")).toBeVisible(),
		);
	},
};
