import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { DropZoneOverlay } from "./DropZoneOverlay";

function zoneRect(canvasElement: HTMLElement): {
	frame: DOMRect;
	zone: DOMRect;
} {
	const frame = canvasElement.querySelector("[data-drop-frame]");
	const zone = frame?.querySelector(".bg-primary\\/20");
	if (!frame || !zone) throw new Error("The drop zone is not drawn");
	return {
		frame: frame.getBoundingClientRect(),
		zone: zone.getBoundingClientRect(),
	};
}

const meta = {
	title: "Panes/DropZoneOverlay",
	component: DropZoneOverlay,
	decorators: [
		(Story) => (
			<div
				data-drop-frame
				className="relative flex h-[240px] w-[420px] rounded-md border border-border bg-background"
			>
				<div className="flex-1 p-3 font-mono text-xs text-muted-foreground">
					$ bun dev
				</div>
				<Story />
			</div>
		),
	],
	args: { position: "right" },
} satisfies Meta<typeof DropZoneOverlay>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Right: Story = {
	play: async ({ canvasElement }) => {
		const { frame, zone } = zoneRect(canvasElement);
		await expect(zone.width).toBeCloseTo((frame.width - 2) / 2, 0);
		await expect(zone.left).toBeGreaterThan(frame.left + 200);
	},
};

export const Left: Story = {
	args: { position: "left" },
};

export const Top: Story = {
	args: { position: "top" },
	play: async ({ canvasElement }) => {
		const { frame, zone } = zoneRect(canvasElement);
		await expect(zone.height).toBeCloseTo((frame.height - 2) / 2, 0);
		await expect(zone.width).toBeCloseTo(frame.width - 2, 0);
	},
};

export const Bottom: Story = {
	args: { position: "bottom" },
};
