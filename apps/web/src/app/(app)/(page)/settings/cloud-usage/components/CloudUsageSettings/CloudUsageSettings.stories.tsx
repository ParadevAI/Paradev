import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { freezeTime } from "@/lib/storybook/freeze-time";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import {
	answerCloudUsage,
	CLOUD_PERIODS,
	CLOUD_USAGE_NOW,
	MEMBER_CLOUD_PERIODS,
} from "../../../fixtures";
import { CloudUsageSettings } from "./CloudUsageSettings";

const meta = {
	beforeEach: () => freezeTime(CLOUD_USAGE_NOW),
	title: "Settings/Cloud usage/Overview",
	component: CloudUsageSettings,
	args: { isAdmin: true },
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
	parameters: webParameters({
		pathname: "/settings/cloud-usage",
		trpc: {
			"cloud.periods.list": CLOUD_PERIODS,
			"cloud.usage.query": answerCloudUsage,
		},
	}),
} satisfies Meta<typeof CloudUsageSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {
	parameters: webParameters({ trpc: { "cloud.periods.list": PENDING } }),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Loading..."),
		).toBeInTheDocument();
	},
};

export const Admin: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("By day")).toBeVisible();
		await expect(
			(await canvas.findAllByText("checkout-retry-backoff"))[0],
		).toBeVisible();
		await expect(canvas.getByRole("link", { name: "Billing" })).toHaveAttribute(
			"href",
			"/settings/billing",
		);
	},
};

export const Member: Story = {
	args: { isAdmin: false },
	parameters: webParameters({
		trpc: { "cloud.periods.list": MEMBER_CLOUD_PERIODS },
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Your cloud usage")).toBeVisible();
		await expect(await canvas.findByText("Your usage by day")).toBeVisible();
	},
};

export const LoadError: Story = {
	parameters: webParameters({
		trpc: { "cloud.periods.list": trpcError("Billing is unavailable") },
	}),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Failed to load usage"),
		).toBeVisible();
	},
};
