import type { Meta, StoryObj } from "@storybook/react-vite";
import type { MachineSize, PlanFamily } from "@superset/shared/billing";
import { expect, fn, userEvent, within } from "storybook/test";
import { Button } from "../ui/button";
import { PlanComparison } from "./PlanComparison";

function family(
	key: string,
	name: string,
	seatPrice: number,
	yearlySeatPrice: number | null,
	cloud: {
		gbHours: number;
		environments: number;
		largestMachineSize: MachineSize;
	} | null,
	maxSeats: number | null,
): PlanFamily {
	return {
		family: key,
		name,
		displayOrder: seatPrice,
		monthly: { id: `${key}_monthly`, name, interval: "month", seatPrice },
		yearly:
			yearlySeatPrice === null
				? null
				: {
						id: `${key}_yearly`,
						name,
						interval: "year",
						seatPrice: yearlySeatPrice,
					},
		legacy: [],
		gbMinutesPerSeat: cloud ? cloud.gbHours * 60 : null,
		advertisedGbHoursPerSeat: cloud?.gbHours ?? null,
		overagePerGbHour: cloud ? 0.06 : null,
		pack: null,
		environments: cloud?.environments ?? null,
		largestMachineSize: cloud?.largestMachineSize ?? "large",
		maxSeats,
	};
}

const CATALOG = [
	family("pro", "Pro", 20, 192, null, 5),
	family(
		"team",
		"Team",
		60,
		576,
		{ gbHours: 1200, environments: 5, largestMachineSize: "xlarge" },
		null,
	),
	family(
		"ultra",
		"Ultra",
		200,
		1920,
		{ gbHours: 4000, environments: 10, largestMachineSize: "2xlarge" },
		null,
	),
];

const MONTHLY_ONLY_CATALOG = [
	family("pro", "Pro", 20, null, null, 5),
	family(
		"team",
		"Team",
		60,
		null,
		{ gbHours: 1200, environments: 5, largestMachineSize: "xlarge" },
		null,
	),
];

const meta = {
	title: "Billing/Plan comparison",
	component: PlanComparison,
	args: {
		catalog: CATALOG,
		loadFailed: false,
		onRetry: fn(),
		currentPlan: "free",
		currentColumn: "free",
		planResolved: true,
		cancelAt: null,
		subscribedYearly: null,
		isYearly: false,
		onYearlyChange: fn(),
		canChangePlan: true,
		isUpgrading: false,
		highlightedFamily: null,
		onAction: fn(),
	},
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof PlanComparison>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FreeOwner: Story = {};

export const YearlyPrices: Story = { args: { isYearly: true } };

export const OnProMonthly: Story = {
	args: { currentPlan: "pro", currentColumn: "pro", subscribedYearly: false },
};

export const CurrentPlanAction: Story = {
	args: {
		...OnProMonthly.args,
		currentPlanAction: (
			<Button variant="ghost" size="sm" className="w-full">
				Cancel plan
			</Button>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Cancel plan" }),
		).toBeVisible();
		await expect(canvas.queryByText("Current plan")).not.toBeInTheDocument();
	},
};

export const ChangeToAnnual: Story = {
	args: {
		currentPlan: "pro",
		currentColumn: "team",
		subscribedYearly: false,
		isYearly: true,
	},
};

export const ChangeInProgress: Story = {
	args: { ...ChangeToAnnual.args, isUpgrading: true },
};

export const CancelScheduled: Story = {
	args: {
		currentPlan: "pro",
		currentColumn: "pro",
		subscribedYearly: false,
		cancelAt: new Date(2026, 11, 31),
	},
};

export const MemberSetToCancel: Story = {
	args: {
		...CancelScheduled.args,
		canChangePlan: false,
		currentPlanAction: false,
	},
	parameters: { surface: "desktop" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Current plan")).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: /Restore|Cancel plan/ }),
		).not.toBeInTheDocument();
	},
};

export const HighlightedPlan: Story = { args: { highlightedFamily: "team" } };

export const MemberOnFree: Story = { args: { canChangePlan: false } };

export const MemberOnPaid: Story = {
	args: {
		currentPlan: "pro",
		currentColumn: "team",
		subscribedYearly: true,
		isYearly: true,
		canChangePlan: false,
	},
};

export const MembershipLoading: Story = { args: { canChangePlan: null } };

export const Enterprise: Story = {
	args: { currentPlan: "enterprise", currentColumn: "enterprise" },
};

export const MonthlyOnlyCatalog: Story = {
	args: { catalog: MONTHLY_ONLY_CATALOG },
};

export const LoadFailed: Story = {
	args: { catalog: [], loadFailed: true },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Retry" }),
		);
		await expect(args.onRetry).toHaveBeenCalledOnce();
	},
};

export const NarrowScroll: Story = {
	decorators: [
		(Story) => (
			<div className="w-[30rem]">
				<Story />
			</div>
		),
	],
};

export const Upgrade: Story = {
	play: async ({ canvasElement, args }) => {
		const [first] = within(canvasElement).getAllByRole("button", {
			name: "Upgrade",
		});
		if (!first) throw new Error("No upgrade button");
		await userEvent.click(first);
		await expect(args.onAction).toHaveBeenCalledWith(
			"upgrade",
			expect.objectContaining({ family: "pro" }),
		);
	},
};
