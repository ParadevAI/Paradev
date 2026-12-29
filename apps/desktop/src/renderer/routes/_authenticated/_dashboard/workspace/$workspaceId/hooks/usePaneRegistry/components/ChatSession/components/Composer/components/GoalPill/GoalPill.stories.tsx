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

async function openMenu(canvasElement: HTMLElement) {
	await userEvent.click(within(canvasElement).getByRole("button"));
	const menu = within(document.body);
	await waitFor(() => expect(menu.getByRole("menu")).toBeVisible());
	return {
		menu,
		items: menu.getAllByRole("menuitem").map((item) => item.textContent),
	};
}

export const Active: Story = {
	play: async ({ args, canvasElement }) => {
		const { menu, items } = await openMenu(canvasElement);
		await expect(items).toEqual([i18n._(PAUSE), i18n._(CLEAR)]);
		await userEvent.click(menu.getByRole("menuitem", { name: i18n._(PAUSE) }));
		await expect(args.onPause).toHaveBeenCalled();
	},
};

export const KeyboardOnly: Story = {
	play: async ({ args, canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button");
		trigger.focus();
		await userEvent.keyboard("{Enter}");
		const pause = await within(document.body).findByRole("menuitem", {
			name: i18n._(PAUSE),
		});
		await waitFor(() => expect(pause).toHaveFocus());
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
		const { items } = await openMenu(canvasElement);
		await expect(items).toEqual([i18n._(CLEAR)]);
	},
};

export const Paused: Story = {
	args: { goal: { ...meta.args.goal, status: "paused" } },
	play: async ({ args, canvasElement }) => {
		const { menu, items } = await openMenu(canvasElement);
		await expect(items).toEqual([i18n._(RESUME), i18n._(CLEAR)]);
		await userEvent.click(menu.getByRole("menuitem", { name: i18n._(RESUME) }));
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
		const { menu, items } = await openMenu(canvasElement);
		await expect(items).toEqual([i18n._(DISMISS)]);
		await userEvent.click(
			menu.getByRole("menuitem", { name: i18n._(DISMISS) }),
		);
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
		const { menu } = await openMenu(canvasElement);
		const panel = menu.getByRole("menu").getBoundingClientRect();
		const lastAction = menu
			.getAllByRole("menuitem")
			.at(-1)
			?.getBoundingClientRect();
		await expect(panel.top).toBeGreaterThanOrEqual(0);
		await expect(lastAction?.bottom).toBeLessThanOrEqual(
			Math.min(panel.bottom, window.innerHeight),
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
