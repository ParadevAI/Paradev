import type { Meta, StoryObj } from "@storybook/react-vite";
import type { PlanFamily } from "@superset/shared/billing";
import { expect, fn, userEvent, within } from "storybook/test";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { PageLink } from "../PageLink";
import { UpgradeCard } from "./UpgradeCard";

function family(
	key: string,
	name: string,
	seatPrice: number,
	displayOrder: number,
	gbHours: number | null,
	maxSeats: number | null,
): PlanFamily {
	return {
		family: key,
		name,
		displayOrder,
		monthly: { id: `${key}_monthly`, name, interval: "month", seatPrice },
		yearly: null,
		legacy: [],
		gbMinutesPerSeat: gbHours ? gbHours * 60 : null,
		advertisedGbHoursPerSeat: gbHours,
		overagePerGbHour: gbHours ? 0.06 : null,
		pack: gbHours ? { gbMinutes: 60, price: 0.06 } : null,
		environments: null,
		maxSeats,
	};
}

const PRO = family("pro", "Pro", 20, 1, null, 5);
const TEAM = family("team", "Team", 60, 2, 1200, 1_000_000);
const offer = (target: PlanFamily) => {
	if (!target.monthly) throw new Error("the fixture bills monthly");
	return { family: target, plan: target.monthly };
};

const meta = {
	title: "Billing/Upgrade card",
	component: UpgradeCard,
	decorators: [withSettingsShell],
	args: {
		offer: offer(PRO),
		currentFamily: null,
		isUpgrading: false,
		onUpgrade: fn(),
		plansLink: (
			<PageLink>
				<a href="/settings/billing/plans">Compare plans</a>
			</PageLink>
		),
	},
} satisfies Meta<typeof UpgradeCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** From Free: every paid feature is new. */
export const FromFree: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Upgrade to Pro")).toBeVisible();
		await expect(canvas.getByText("Automations")).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Upgrade" }));
		await expect(args.onUpgrade).toHaveBeenCalledOnce();
	},
};

/** From Pro: only what Team adds, not the features Pro already has. */
export const FromPro: Story = {
	args: {
		offer: offer(TEAM),
		currentFamily: PRO,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Cloud GB-hours per seat each month"),
		).toBeVisible();
		await expect(canvas.queryByText("Automations")).not.toBeInTheDocument();
	},
};

export const Upgrading: Story = {
	args: { isUpgrading: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Upgrade" }),
		).toBeDisabled();
	},
};
