import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { freezeTime } from "@/lib/storybook/freeze-time";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import {
	answerCloudUsage,
	CLOUD_PERIODS,
	CLOUD_USAGE_NOW,
} from "../../../../fixtures";
import { CloudWorkspacesSettings } from "./CloudWorkspacesSettings";

const meta = {
	beforeEach: () => freezeTime(CLOUD_USAGE_NOW),
	title: "Settings/Cloud usage/Workspaces",
	component: CloudWorkspacesSettings,
	args: { isAdmin: true },
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
	parameters: webParameters({
		pathname: "/settings/cloud-usage/workspaces",
		trpc: {
			"cloud.periods.list": CLOUD_PERIODS,
			"cloud.usage.query": answerCloudUsage,
		},
	}),
} satisfies Meta<typeof CloudWorkspacesSettings>;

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
		await expect(
			await canvas.findByText("oauth-scopes-migration"),
		).toBeVisible();
		await expect(canvas.getByText("mobile-deeplinks")).toBeVisible();
	},
};

export const FilteredFromUrl: Story = {
	parameters: webParameters({ searchParams: { status: "failed" } }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("terraform-drift-sweep"),
		).toBeVisible();
		await expect(
			canvas.queryByText("oauth-scopes-migration"),
		).not.toBeInTheDocument();
	},
};

export const LoadError: Story = {
	parameters: webParameters({
		trpc: { "cloud.usage.query": trpcError("Usage is unavailable") },
	}),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Failed to load usage"),
		).toBeVisible();
	},
};
