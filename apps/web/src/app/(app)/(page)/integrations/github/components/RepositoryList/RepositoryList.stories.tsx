import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import { RepositoryList } from "./RepositoryList";

function repository(
	name: string,
	defaultBranch: string,
	isPrivate: boolean,
	index: number,
) {
	return {
		id: `repo_${index}`,
		installationId: "inst_northwind",
		organizationId: "org_northwind",
		repoId: String(81234500 + index),
		owner: "northwind-labs",
		name,
		fullName: `northwind-labs/${name}`,
		defaultBranch,
		isPrivate,
		createdAt: new Date("2026-03-04T10:00:00.000Z"),
		updatedAt: new Date("2026-11-17T08:20:00.000Z"),
	};
}

const REPOSITORIES = [
	repository("storefront", "main", true, 1),
	repository("billing-service", "main", true, 2),
	repository("design-system", "develop", false, 3),
	repository("docs", "main", false, 4),
];

const meta = {
	title: "Integrations/GitHub/Repository list",
	component: RepositoryList,
	args: { organizationId: "org_northwind" },
	decorators: [
		(Story) => (
			<div className="max-w-2xl p-6">
				<Story />
			</div>
		),
	],
	parameters: webParameters({
		trpc: { "integration.github.listRepositories": REPOSITORIES },
	}),
} satisfies Meta<typeof RepositoryList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Repositories: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("northwind-labs/storefront"),
		).toBeVisible();
		await expect(canvas.getByText("4 repositories")).toBeVisible();
	},
};

export const Loading: Story = {
	parameters: webParameters({
		trpc: { "integration.github.listRepositories": PENDING },
	}),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Loading repositories..."),
		).toBeVisible();
	},
};

export const LoadFailed: Story = {
	parameters: webParameters({
		trpc: {
			"integration.github.listRepositories": trpcError("GitHub is unavailable"),
		},
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Failed to load repositories. Please try again."),
		).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Retry" })).toBeVisible();
	},
};

export const Empty: Story = {
	parameters: webParameters({
		trpc: { "integration.github.listRepositories": [] },
	}),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", {
				name: "Sync Repositories",
			}),
		).toBeVisible();
	},
};

async function expectSpinningWrapper(button: HTMLElement) {
	const spinning = button.querySelector(".animate-spin");
	await expect(spinning?.tagName).toBe("SPAN");
	await expect(spinning?.querySelector("svg")).not.toBeNull();
	await expect(button.querySelector("svg.animate-spin")).toBeNull();
}

export const Syncing: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByRole("button", { name: "Sync" }));
		const button = await canvas.findByRole("button", { name: "Syncing..." });
		await expect(button).toBeDisabled();
		await expectSpinningWrapper(button);
	},
};

export const EmptySyncing: Story = {
	parameters: webParameters({
		trpc: { "integration.github.listRepositories": [] },
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Sync Repositories" }),
		);
		const button = await canvas.findByRole("button", { name: "Syncing..." });
		await expect(button).toBeDisabled();
		await expectSpinningWrapper(button);
	},
};

export const SyncStarted: Story = {
	parameters: webParameters({
		trpc: {
			"integration.github.listRepositories": REPOSITORIES,
			"integration.github.triggerSync": { success: true },
		},
	}),
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", { name: "Sync" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByText("Sync started")).toBeVisible(),
		);
	},
};

export const SyncFailed: Story = {
	parameters: webParameters({
		trpc: {
			"integration.github.listRepositories": REPOSITORIES,
			"integration.github.triggerSync": trpcError(
				"GitHub sync requires the Pro plan.",
			),
		},
	}),
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", { name: "Sync" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByText("Sync failed")).toBeVisible(),
		);
	},
};
