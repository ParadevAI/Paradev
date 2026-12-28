import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { useState } from "react";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { GoalBar } from "./GoalBar";

const OBJECTIVE =
	"All tests in packages/billing pass and the invoice page shows the new totals";

const meta = {
	component: GoalBar,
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
		goal: {
			objective: OBJECTIVE,
			status: "active",
			actions: ["pause", "resume", "clear"],
		},
		onPause: fn(),
		onResume: fn(),
		onClear: fn(),
	},
} satisfies Meta<typeof GoalBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const buttonNames = (canvasElement: HTMLElement) =>
	within(canvasElement)
		.getAllByRole("button")
		.map((button) => button.textContent)
		.filter((name) => name !== OBJECTIVE);

export const Active: Story = {
	play: async ({ args, canvasElement }) => {
		const pause = i18n._(msg({ message: "Pause" }));
		await expect(buttonNames(canvasElement)).toEqual([
			pause,
			i18n._(msg({ message: "Clear", context: "remove the goal" })),
		]);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: pause }),
		);
		await expect(args.onPause).toHaveBeenCalled();
	},
};

export const ActiveWithoutPause: Story = {
	args: {
		goal: { objective: OBJECTIVE, status: "active", actions: ["clear"] },
	},
	play: async ({ canvasElement }) => {
		await expect(buttonNames(canvasElement)).toEqual([
			i18n._(msg({ message: "Clear", context: "remove the goal" })),
		]);
	},
};

export const Paused: Story = {
	args: { goal: { ...meta.args.goal, status: "paused" } },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Resume" })),
			}),
		);
		await expect(args.onResume).toHaveBeenCalled();
	},
};

export const KeepsFocusWhenPaused: Story = {
	render: function PausableGoalBar(args) {
		const [status, setStatus] = useState(args.goal.status);
		return (
			<GoalBar
				{...args}
				goal={{ ...args.goal, status }}
				onPause={() => setStatus("paused")}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const button = (name: string) =>
			within(canvasElement).getByRole("button", { name });
		button(i18n._(msg({ message: "Pause" }))).focus();
		await userEvent.keyboard("{Enter}");
		await expect(button(i18n._(msg({ message: "Resume" })))).toHaveFocus();
	},
};

export const Blocked: Story = {
	args: { goal: { ...meta.args.goal, status: "blocked" } },
};

export const LimitReached: Story = {
	args: { goal: { ...meta.args.goal, status: "limited" } },
};

export const Complete: Story = {
	args: { goal: { ...meta.args.goal, status: "complete" } },
	play: async ({ args, canvasElement }) => {
		const dismiss = i18n._(msg({ message: "Dismiss" }));
		await expect(buttonNames(canvasElement)).toEqual([dismiss]);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: dismiss }),
		);
		await expect(args.onClear).toHaveBeenCalled();
	},
};

export const NarrowGerman: Story = {
	parameters: { paneWidth: 280 },
	globals: { locale: "de" },
	args: { goal: { ...meta.args.goal, status: "paused" } },
	play: async ({ canvasElement }) => {
		expectSoundLayout(
			canvasElement.querySelector("[data-testid=frame]") ?? canvasElement,
		);
	},
};
