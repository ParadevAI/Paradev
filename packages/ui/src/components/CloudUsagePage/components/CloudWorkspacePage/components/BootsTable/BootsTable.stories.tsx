import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	pagesQuery,
	withSettingsShell,
	workspaceArgs,
} from "../../../../fixtures";
import type { CloudBoots } from "../../../../types";
import type { Priced } from "../../../../utils/priced";
import { BootsTable } from "./BootsTable";

type Boot = Priced<CloudBoots>["items"][number];

const RATE = 0.06;
const range = workspaceArgs("asleep").workspace.data?.range ?? {
	from: new Date("2026-11-01T07:00:00Z"),
	to: new Date("2026-12-01T08:00:00Z"),
};

function boot(
	day: number,
	minutes: number,
	endReason: Boot["endReason"],
	running = false,
): Boot {
	const startedAt = new Date(Date.UTC(2026, 10, day, 16, 5));
	const gbHours = (minutes / 60) * 8;
	return {
		id: `boot-${day}`,
		sessionId: `session-${day}`,
		workspace: { id: "ws-1", name: "checkout-retry-sync" },
		user: null,
		startedAt,
		stoppedAt: running
			? null
			: new Date(startedAt.getTime() + minutes * 60_000),
		minutes,
		size: "medium",
		memoryGb: 8,
		vcpus: 4,
		endReason,
		gbHours,
		usageUsd: Math.round(gbHours * RATE * 100) / 100,
	};
}

/** One boot for each way a boot can end, newest first. */
const everyEnding: Boot[] = [
	boot(18, 42, null, true),
	boot(17, 185, "idle"),
	boot(16, 96, "user"),
	boot(15, 310, "usage_limit"),
	boot(14, 12, "archived"),
	boot(13, 61, "restarted"),
	boot(12, 0.4, "failed"),
	boot(11, 0, "released"),
	boot(10, 27, "crashed"),
	boot(9, 150, "unknown"),
];

const page = (items: Boot[]): Priced<CloudBoots> => ({
	range,
	items,
	nextCursor: null,
});

const meta = {
	title: "Cloud usage/Boots table",
	component: BootsTable,
	decorators: [
		(Story) => (
			<div className="@container">
				<Story />
			</div>
		),
		withSettingsShell,
	],
	args: {
		pages: pagesQuery([page(everyEnding)]),
		rowCount: everyEnding.length,
		page: 0,
		onPage: () => undefined,
		rows: 15,
		onRows: () => undefined,
	},
} satisfies Meta<typeof BootsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every ending a boot can have, a boot still running, and one whose ending was not recorded. */
export const EveryEnding: Story = {};

export const NoBoots: Story = {
	args: { pages: pagesQuery([page([])]), rowCount: 0 },
};

export const FirstPage: Story = {
	args: {
		pages: {
			...pagesQuery([page(everyEnding.slice(0, 4))]),
			hasNextPage: true,
		},
	},
};

export const LoadingNextPage: Story = {
	args: {
		pages: {
			...pagesQuery([page(everyEnding.slice(0, 4))]),
			hasNextPage: true,
			isFetchingNextPage: true,
		},
	},
};

export const SecondPage: Story = {
	args: {
		pages: pagesQuery([
			page(everyEnding.slice(0, 4)),
			page(everyEnding.slice(4)),
		]),
		page: 1,
	},
};

export const Loading: Story = {
	args: { pages: pagesQuery<Priced<CloudBoots>>(undefined) },
};

export const LoadError: Story = {
	args: { pages: pagesQuery<Priced<CloudBoots>>(undefined, true) },
};
