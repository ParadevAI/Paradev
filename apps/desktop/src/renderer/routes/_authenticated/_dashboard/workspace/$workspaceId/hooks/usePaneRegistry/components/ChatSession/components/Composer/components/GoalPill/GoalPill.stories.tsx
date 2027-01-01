import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { GoalPill } from "./GoalPill";

const OBJECTIVE =
	"All tests in packages/billing pass and the invoice page shows the new totals";

const meta = {
	component: GoalPill,
	decorators: [
		(Story) => (
			<div className="flex h-72 w-96 items-end">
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
} satisfies Meta<typeof GoalPill>;

export default meta;
type Story = StoryObj<typeof meta>;

const PAUSE = msg({ message: "Pause" });
const RESUME = msg({ message: "Resume" });
const CLEAR = msg({ message: "Clear", context: "remove the goal" });
const DISMISS = msg({ message: "Dismiss" });

async function openPanel(canvasElement: HTMLElement) {
	await userEvent.click(within(canvasElement).getByRole("button"));
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(dialog).toBeVisible());
	const panel = within(dialog);
	return {
		dialog,
		panel,
		actions: panel.getAllByRole("button").map((button) => button.textContent),
	};
}

export const Active: Story = {
	play: async ({ args, canvasElement }) => {
		const { panel, actions } = await openPanel(canvasElement);
		await expect(actions).toEqual([i18n._(PAUSE), i18n._(CLEAR)]);
		await userEvent.click(panel.getByRole("button", { name: i18n._(PAUSE) }));
		await expect(args.onPause).toHaveBeenCalled();
	},
};

export const KeyboardOnly: Story = {
	play: async ({ args, canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button");
		trigger.focus();
		await userEvent.keyboard("{Enter}");
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toHaveFocus());
		await userEvent.tab();
		await expect(
			within(dialog).getByRole("button", { name: i18n._(PAUSE) }),
		).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onPause).toHaveBeenCalled();
		await waitFor(() => expect(trigger).toHaveFocus());
	},
};

export const ActiveWithoutPause: Story = {
	args: {
		goal: { objective: OBJECTIVE, status: "active", actions: ["clear"] },
	},
	play: async ({ canvasElement }) => {
		const { actions } = await openPanel(canvasElement);
		await expect(actions).toEqual([i18n._(CLEAR)]);
	},
};

export const Paused: Story = {
	args: { goal: { ...meta.args.goal, status: "paused" } },
	play: async ({ args, canvasElement }) => {
		const { panel, actions } = await openPanel(canvasElement);
		await expect(actions).toEqual([i18n._(RESUME), i18n._(CLEAR)]);
		await userEvent.click(panel.getByRole("button", { name: i18n._(RESUME) }));
		await expect(args.onResume).toHaveBeenCalled();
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
		const { panel, actions } = await openPanel(canvasElement);
		await expect(actions).toEqual([i18n._(DISMISS)]);
		await userEvent.click(panel.getByRole("button", { name: i18n._(DISMISS) }));
		await expect(args.onClear).toHaveBeenCalled();
	},
};

export const LongObjective: Story = {
	args: {
		goal: {
			...meta.args.goal,
			objective: Array.from(
				{ length: 14 },
				(_, step) =>
					`${step + 1}. Fix the failing spec in packages/billing/src/invoice/step${step + 1}.test.ts and run the suite again`,
			).join("\n"),
		},
	},
	play: async ({ canvasElement }) => {
		const { dialog, panel } = await openPanel(canvasElement);
		const box = dialog.getBoundingClientRect();
		const actions = panel
			.getAllByRole("button")
			.map((button) => button.getBoundingClientRect());
		await expect(box.top).toBeGreaterThanOrEqual(0);
		await expect(actions.at(-1)?.bottom).toBeLessThanOrEqual(
			Math.min(box.bottom, window.innerHeight),
		);
		dialog.scrollTop = dialog.scrollHeight;
		const objective = document.getElementById(
			dialog.getAttribute("aria-describedby") ?? "",
		);
		await expect(objective?.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			actions[0]?.top ?? 0,
		);
	},
};

export const IconOnly: Story = {
	args: { iconOnly: true, goal: { ...meta.args.goal, status: "paused" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Goal paused" })),
			}),
		).toBeVisible();
	},
};
