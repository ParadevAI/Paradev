import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@superset/ui/button";
import { expect, within } from "storybook/test";
import { PaneFallback } from "./PaneFallback";

const meta = {
	title: "Panes/PaneFallback",
	component: PaneFallback,
	decorators: [
		(Story) => (
			<div className="flex h-[240px] w-[420px] rounded-md border border-border bg-background">
				<Story />
			</div>
		),
	],
	args: {
		title: "This pane can't be shown",
		detail: "Unknown pane type: notebook",
		children: (
			<Button variant="outline" size="sm">
				Close pane
			</Button>
		),
	},
} satisfies Meta<typeof PaneFallback>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UnknownPane: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Unknown pane type: notebook"),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Close pane" }),
		).toBeVisible();
	},
};

export const ErrorWithTwoActions: Story = {
	args: {
		title: "This pane hit an error",
		detail: "Cannot read properties of undefined (reading 'cols')",
		children: (
			<>
				<Button variant="outline" size="sm">
					Retry
				</Button>
				<Button variant="outline" size="sm">
					Close pane
				</Button>
			</>
		),
	},
};

export const LongDetail: Story = {
	args: {
		title: "This pane hit an error",
		detail:
			"Failed to open /Users/ada/code/paradev/apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/RightPaneArea/RightPaneArea.tsx: the file is larger than the 10 MB limit for the editor pane, and the host did not answer the request for a partial read within the time limit. Open the file in an external editor, or close this pane and open a smaller file.",
	},
	play: async ({ canvasElement }) => {
		const detail = await within(canvasElement).findByText(/Failed to open/);
		await expect(detail.scrollHeight).toBeGreaterThan(detail.clientHeight);
		const pane = (detail.parentElement ?? detail).getBoundingClientRect();
		const box = detail.getBoundingClientRect();
		await expect(box.left).toBeGreaterThanOrEqual(pane.left);
		await expect(box.right).toBeLessThanOrEqual(pane.right);
	},
};
