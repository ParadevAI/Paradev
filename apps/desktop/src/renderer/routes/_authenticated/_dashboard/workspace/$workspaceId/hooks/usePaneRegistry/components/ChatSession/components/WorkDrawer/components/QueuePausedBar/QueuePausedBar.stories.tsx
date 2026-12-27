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

const resumeComesFirst = async (canvasElement: HTMLElement) => {
	const buttons = within(canvasElement).getAllByRole("button");
	await expect(buttons.map((button) => button.textContent)).toEqual([
		i18n._(msg({ message: "Resume" })),
		i18n._(msg({ message: "Clear all" })),
	]);
	const [resume, clear] = buttons.map((button) =>
		button.getBoundingClientRect(),
	);
	if (!resume || !clear) throw new Error("buttons missing");
	const readsFirst =
		resume.bottom <= clear.top ||
		(resume.top === clear.top && resume.right <= clear.left);
	await expect(readsFirst).toBe(true);
};

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const Interrupted: Story = {
	play: async ({ args, canvasElement }) => {
		await resumeComesFirst(canvasElement);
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

export const Recovery: Story = { args: { reason: "recovery" } };

export const Shutdown: Story = { args: { reason: "shutdown" } };

export const NotActionable: Story = { args: { actionable: false } };

export const Narrow: Story = {
	parameters: { paneWidth: 240 },
	args: { reason: "shutdown" },
	play: async ({ canvasElement }) => {
		expectSoundLayout(frame(canvasElement));
		await resumeComesFirst(canvasElement);
	},
};

export const NarrowGerman: Story = {
	...Narrow,
	args: { reason: "interrupt" },
	globals: { locale: "de" },
};
