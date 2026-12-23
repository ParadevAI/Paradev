import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectInsideBox,
	expectNoPageScroll,
	expectReachableByTab,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PdevUsageContent } from "../PdevUsage/components/PdevUsageContent";
import { ContextWindowRing } from "./ContextWindowRing";

const NOW = new Date("2026-12-08T12:00:00Z");
const monthly = (spentUsd: number) => ({
	id: "monthly",
	label: "Monthly",
	usedPercent: Math.round((spentUsd / 20) * 100),
	resetsAt: new Date("2027-01-01T00:00:00Z"),
	spentUsd,
	limitUsd: 20,
});

const meta = {
	component: ContextWindowRing,
	decorators: [
		(Story) => (
			<div className="flex h-72 w-96 items-end justify-end">
				<Story />
			</div>
		),
	],
	args: {
		usage: { contextUsed: 48_200, contextSize: 200_000, costUsd: 0.42 },
		onCompact: fn(),
	},
} satisfies Meta<typeof ContextWindowRing>;

export default meta;
type Story = StoryObj<typeof meta>;

const openPopover = async (canvasElement: HTMLElement) => {
	const ring = canvasElement.querySelector<HTMLElement>(
		"[data-testid=context-window-ring]",
	);
	if (!ring) throw new Error("The context window ring did not render");
	await expectReachableByTab(ring, 2);
	await userEvent.keyboard("{Enter}");
	const popover = await within(document.body).findByRole("dialog", {
		name: i18n._(msg({ message: "Context window" })),
	});
	await waitFor(() => expect(popover).toBeVisible());
	return popover;
};

export const Normal: Story = {};

export const Empty: Story = {
	args: { usage: { contextUsed: 0, contextSize: 200_000 } },
};

export const Warning: Story = {
	args: { usage: { contextUsed: 158_000, contextSize: 200_000 } },
};

export const Critical: Story = {
	args: { usage: { contextUsed: 196_500, contextSize: 200_000 } },
};

export const OverFull: Story = {
	args: { usage: { contextUsed: 1_250_000, contextSize: 1_000_000 } },
};

export const Open: Story = {
	play: async ({ args, canvasElement }) => {
		const popover = await openPopover(canvasElement);
		await userEvent.click(
			within(popover).getByRole("button", {
				name: i18n._(msg({ message: "Compact now" })),
			}),
		);
		await expect(args.onCompact).toHaveBeenCalled();
	},
};

export const OpenCompactDisabled: Story = {
	args: { compactDisabled: true },
	play: async ({ canvasElement }) => {
		const popover = await openPopover(canvasElement);
		await expect(
			within(popover).getByRole("button", {
				name: i18n._(msg({ message: "Compact now" })),
			}),
		).toBeDisabled();
	},
};

export const OpenNoCompactNoCost: Story = {
	args: {
		onCompact: undefined,
		usage: { contextUsed: 12_345_678, contextSize: 98_765_432 },
	},
	play: async ({ canvasElement }) => {
		const popover = await openPopover(canvasElement);
		expectInsideBox(popover);
		expectNoPageScroll();
	},
};

export const OpenLargeCost: Story = {
	args: {
		usage: {
			contextUsed: 987_654_321,
			contextSize: 1_000_000_000,
			costUsd: 123_456.78,
		},
	},
	play: async ({ canvasElement }) => {
		const popover = await openPopover(canvasElement);
		expectInsideBox(popover);
		expectNoPageScroll();
	},
};

export const OpenPdev: Story = {
	args: {
		usage: { contextUsed: 84_000, contextSize: 1_000_000 },
		children: (
			<PdevUsageContent costUsd={0.42} now={NOW} windows={[monthly(7)]} />
		),
	},
	play: async ({ canvasElement }) => {
		const popover = await openPopover(canvasElement);
		expectInsideBox(popover);
		expectNoPageScroll();
	},
};

export const OpenPdevNearLimit: Story = {
	args: {
		usage: { contextUsed: 820_000, contextSize: 1_000_000 },
		children: (
			<PdevUsageContent costUsd={3.1} now={NOW} windows={[monthly(19)]} />
		),
	},
	play: async ({ canvasElement }) => {
		const popover = await openPopover(canvasElement);
		expectInsideBox(popover);
		expectNoPageScroll();
	},
};
