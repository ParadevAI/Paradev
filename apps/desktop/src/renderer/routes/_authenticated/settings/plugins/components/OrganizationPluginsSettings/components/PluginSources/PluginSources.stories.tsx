import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, within } from "storybook/test";
import { PluginSources } from "./PluginSources";

const NOW = new Date("2026-12-04T20:00:00.000Z");

const SOURCE = {
	id: "5d6e7f80-91a2-4b3c-8d4e-5f6a7b8c9d0e",
	organizationId: "story-organization",
	repo: "acme/agent-plugins",
	ref: null,
	path: "",
	syncedSha: "4f2a9c1",
	syncedAt: new Date("2026-12-04T19:42:00.000Z"),
	syncError: null,
	syncProblems: null,
	addedByUserId: "a1b2c3d4-0000-4000-8000-000000000001",
	createdAt: new Date("2026-11-20T09:00:00.000Z"),
	updatedAt: new Date("2026-12-04T19:42:00.000Z"),
	syncsAsGithubLogin: "maya-chen",
};

const meta = {
	component: PluginSources,
	beforeEach: () => freezeTime(NOW),
	parameters: {
		cloud: {
			"plugins.organization.sources.list": () => [
				SOURCE,
				{
					...SOURCE,
					id: "6e7f8091-a2b3-4c4d-8e5f-6a7b8c9d0e1f",
					repo: "acme/internal-tools",
					ref: "release",
					path: "plugins",
					syncedAt: new Date("2026-12-03T08:00:00.000Z"),
					syncError: null,
					syncProblems: [
						{ name: "deploy-helper", reason: "plugin.json has no name" },
					],
					syncsAsGithubLogin: null,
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
} satisfies Meta<typeof PluginSources>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Typical: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("acme/agent-plugins");
		await expect(canvasElement).toHaveTextContent("Synced 18 minutes ago");
		await expect(
			canvas.getByText("deploy-helper: plugin.json has no name"),
		).toBeVisible();
	},
};

export const Empty: Story = {
	parameters: { cloud: { "plugins.organization.sources.list": () => [] } },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("No repositories yet.");
	},
};

export const Loading: Story = {
	parameters: { cloud: {} },
	play: async ({ canvasElement }) => {
		await expect(canvasElement).not.toHaveTextContent("No repositories yet.");
	},
};

export const LoadFailed: Story = {
	parameters: {
		cloud: {
			"plugins.organization.sources.list": () => {
				throw new Error("Only organization owners and admins can do this.");
			},
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Could not load repositories.");
		await expect(canvas.queryByText("No repositories yet.")).toBeNull();
	},
};

export const LongRepositoryAndBranch: Story = {
	parameters: {
		cloud: {
			"plugins.organization.sources.list": () => [
				{
					...SOURCE,
					repo: "acme-platform-infrastructure/customer-analytics-warehouse-agent-plugins",
					ref: "feature/maximilian/very-long-branch-name-for-the-new-billing-export",
					path: "packages/agents/plugins/marketplace",
					syncError:
						"GitHub returned 404 for .claude-plugin/marketplace.json on feature/maximilian/very-long-branch-name-for-the-new-billing-export. Check that the file exists and that the Paradev GitHub App can read the repository.",
				},
			],
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const sync = await canvas.findByRole("button", { name: "Sync now" });
		const row = sync.closest(".items-start");
		if (!row) throw new Error("Expected the source row");
		const status = within(row as HTMLElement).getByText(
			/Synced 18 minutes ago/,
		);
		await expect(status.scrollWidth).toBeLessThanOrEqual(status.clientWidth);
		expectSoundLayout(row);
	},
};

export const ManyRows: Story = {
	parameters: {
		cloud: {
			"plugins.organization.sources.list": () =>
				Array.from({ length: 15 }, (_, index) => ({
					...SOURCE,
					id: `7f809102-b3c4-4d5e-8f60-${String(index).padStart(12, "0")}`,
					repo: `acme/plugins-team-${index + 1}`,
				})),
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("acme/plugins-team-15");
		await expect(
			canvas.getAllByRole("button", { name: "Sync now" }),
		).toHaveLength(15);
	},
};
