import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, within } from "storybook/test";
import { PluginAccessTable } from "./PluginAccessTable";

const PLUGIN = {
	name: "release-notes",
	version: "1.4.2",
	marketplace: "acme",
	description: "Drafts release notes from merged pull requests.",
	connector: null,
	sourceId: "5d6e7f80-91a2-4b3c-8d4e-5f6a7b8c9d0e",
	repo: "acme/agent-plugins",
	policy: { owner: "installed", admin: "installed", member: "available" },
	removedFromSourceAt: null,
	updatedAt: new Date("2026-12-04T19:42:00.000Z"),
};

const meta = {
	component: PluginAccessTable,
	parameters: {
		cloud: {
			"plugins.organization.list": () => [
				PLUGIN,
				{
					...PLUGIN,
					name: "deploy-helper",
					version: "0.9.0",
					policy: { owner: "available", admin: "available" },
					removedFromSourceAt: new Date("2026-12-02T10:00:00.000Z"),
				},
			],
		} satisfies StoryCloudAnswers,
	},
	decorators: [
		(Story, { parameters }) => (
			<StoryCloudTrpcProvider answers={parameters.cloud as StoryCloudAnswers}>
				<div className="w-full max-w-4xl">
					<Story />
				</div>
			</StoryCloudTrpcProvider>
		),
	],
} satisfies Meta<typeof PluginAccessTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Typical: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const member = await canvas.findByRole("combobox", {
			name: "Member access to deploy-helper",
		});
		await expect(member).toHaveTextContent("Unavailable");
		await expect(
			canvas.getByRole("combobox", { name: "Owner access to release-notes" }),
		).toHaveTextContent("Installed");
		await expect(canvas.getByText("No longer in source")).toBeVisible();
	},
};

export const Empty: Story = {
	parameters: { cloud: { "plugins.organization.list": () => [] } },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText(
			"No plugins yet. Add a repository to sync them.",
		);
	},
};

export const Loading: Story = {
	parameters: { cloud: {} },
	play: async ({ canvasElement }) => {
		await expect(canvasElement).not.toHaveTextContent("No plugins yet.");
	},
};

export const LoadFailed: Story = {
	parameters: {
		cloud: {
			"plugins.organization.list": () => {
				throw new Error("Paradev could not reach the server.");
			},
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Could not load plugins.");
		await expect(canvas.queryByText(/No plugins yet/)).toBeNull();
	},
};

export const LongNamesAndManyRows: Story = {
	parameters: {
		cloud: {
			"plugins.organization.list": () =>
				Array.from({ length: 14 }, (_, index) => ({
					...PLUGIN,
					name:
						index === 0
							? "customer-analytics-warehouse-nightly-backfill-assistant"
							: `team-plugin-${index + 1}`,
					version: index === 0 ? "12.104.3-beta.17" : "1.0.0",
					repo: "acme-platform-infrastructure/customer-analytics-warehouse-agent-plugins",
				})),
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const version = await canvas.findByText("12.104.3-beta.17");
		await expect(version.scrollWidth).toBeLessThanOrEqual(version.clientWidth);
		await expect(canvas.getAllByRole("row")).toHaveLength(15);
		expectSoundLayout(canvasElement.firstElementChild ?? canvasElement);
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="w-[520px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const select = await canvas.findByRole("combobox", {
			name: "Member access to deploy-helper",
		});
		const name = canvas.getByText("deploy-helper");
		await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
		await expect(select).toBeVisible();
	},
};
