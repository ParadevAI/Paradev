import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { QueuePausedBar } from "./QueuePausedBar";

const meta = {
	component: QueuePausedBar,
	decorators: [
		(Story, { parameters }) => (
			<div
				className="rounded-t-2xl border bg-muted/40"
				data-testid="frame"
				style={{ width: parameters.paneWidth ?? 640 }}
			>
				<Story />
			</div>
		),
	],
	args: {
		actionable: true,
		reason: "interrupt",
		onClear: fn(),
		onResume: fn(),
	},
} satisfies Meta<typeof QueuePausedBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const Interrupted: Story = {
	play: async ({ args, canvasElement }) => {
		await expectReachableByTab(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Resume" })),
			}),
			3,
		);
		await userEvent.keyboard("{Enter}");
		await expect(args.onResume).toHaveBeenCalled();
	},
};

export const UsageLimit: Story = { args: { reason: "limit" } };

export const Shutdown: Story = { args: { reason: "shutdown" } };

export const NotActionable: Story = { args: { actionable: false } };

export const Narrow: Story = {
	parameters: { paneWidth: 240 },
	args: { reason: "shutdown" },
	play: async ({ canvasElement }) => {
		expectSoundLayout(frame(canvasElement));
		const icon = frame(canvasElement).querySelector("svg");
		const reason = within(canvasElement).getByText(
			i18n._(msg({ message: "Queue paused when Paradev closed" })),
		);
		const lineHeight = Number.parseFloat(getComputedStyle(reason).lineHeight);
		const iconBox = icon?.getBoundingClientRect();
		const reasonTop = reason.getBoundingClientRect().top;
		await expect(iconBox?.top).toBeGreaterThanOrEqual(reasonTop);
		await expect(iconBox?.bottom).toBeLessThanOrEqual(reasonTop + lineHeight);
		const box = (name: string) =>
			within(canvasElement)
				.getByRole("button", { name })
				.getBoundingClientRect();
		const clear = box(i18n._(msg({ message: "Clear all" })));
		const resume = box(i18n._(msg({ message: "Resume" })));
		await expect(clear.top).toBe(resume.top);
	},
};

export const NarrowGerman: Story = {
	...Narrow,
	globals: { locale: "de" },
};
