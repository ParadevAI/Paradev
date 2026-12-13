import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { BILLING_PROJECT, BILLING_PROJECT_WITH_FOLDERS } from "../../fixtures";
import { BulkActionsStory } from "../../storybook/BulkActionsStory";
import { prepareSidebarStory } from "../../storybook/prepareSidebarStory";

const meta = {
	component: BulkActionsStory,
	beforeEach: prepareSidebarStory,
	args: { project: BILLING_PROJECT, headerLabel: "Projects" },
} satisfies Meta<typeof BulkActionsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

async function selectRows(canvasElement: HTMLElement, names: string[]) {
	const canvas = within(canvasElement);
	const user = userEvent.setup();
	await user.keyboard("{Meta>}");
	for (const name of names) await user.click(canvas.getByText(name));
	await user.keyboard("{/Meta}");
	for (const name of names) await user.hover(canvas.getByText(name));
	await user.hover(canvas.getByText("Billing service"));
	await waitFor(
		() =>
			expect(
				document.querySelector("[data-dashboard-sidebar-hover-card]"),
			).toBeNull(),
		{ timeout: 3000 },
	);
	return within(await canvas.findByRole("toolbar"));
}

export const NothingSelected: Story = {};

export const TwoLocalWorkspacesSelected: Story = {
	play: async ({ canvasElement }) => {
		const toolbar = await selectRows(canvasElement, [
			"Retry failed invoice webhooks",
			"Fix tax rounding on refunds",
		]);
		await expect(toolbar.getByText("2 workspaces")).toBeVisible();
		await expect(
			toolbar.getByRole("button", { name: "Ungroup selected workspaces" }),
		).toBeDisabled();
		await expect(
			toolbar.getByRole("button", { name: "Delete selected workspaces" }),
		).toBeVisible();
		await expect(
			toolbar.queryByRole("button", {
				name: "Archive selected cloud workspaces",
			}),
		).not.toBeInTheDocument();
	},
};

export const CloudWorkspaceSelected: Story = {
	play: async ({ canvasElement }) => {
		const toolbar = await selectRows(canvasElement, [
			"Move ledger to the new schema",
		]);
		await expect(toolbar.getByText("1 workspace")).toBeVisible();
		await expect(
			toolbar.getByRole("button", {
				name: "Archive selected cloud workspaces",
			}),
		).toBeVisible();
	},
};

export const WorkspaceInAFolderSelected: Story = {
	args: { project: BILLING_PROJECT_WITH_FOLDERS },
	play: async ({ canvasElement }) => {
		const toolbar = await selectRows(canvasElement, [
			"Dunning email templates",
		]);
		await expect(
			toolbar.getByRole("button", { name: "Ungroup selected workspaces" }),
		).toBeEnabled();
	},
};

export const ClearingTheSelectionBringsTheHeaderBack: Story = {
	play: async ({ canvasElement }) => {
		const toolbar = await selectRows(canvasElement, [
			"Fix tax rounding on refunds",
		]);
		await userEvent.click(
			toolbar.getByRole("button", { name: "Clear workspace selection" }),
		);
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("button", { name: "Projects" }),
			).toBeVisible(),
		);
	},
};

export const UnderTheShellHeaderTheToolbarCoversSearchNotTheLaneHeader: Story =
	{
		args: { hasShellHeader: true },
		play: async ({ canvasElement }) => {
			const canvas = within(canvasElement);
			const rowTop = () =>
				canvas.getByText("Fix tax rounding on refunds").getBoundingClientRect()
					.top;
			const rowTopBefore = rowTop();
			const toolbar = await selectRows(canvasElement, [
				"Retry failed invoice webhooks",
				"Fix tax rounding on refunds",
			]);
			const toolbarRect = canvas.getByRole("toolbar").getBoundingClientRect();
			const searchRect = canvas
				.getByRole("button", { name: /Search/ })
				.getBoundingClientRect();
			const laneHeader = canvas.getByRole("button", { name: "Projects" });
			await expect(toolbar.getByText("2 workspaces")).toBeVisible();
			await expect(laneHeader).toBeVisible();
			await expect(Math.round(toolbarRect.top)).toBe(
				Math.round(searchRect.top),
			);
			await expect(toolbarRect.bottom).toBeLessThanOrEqual(
				laneHeader.getBoundingClientRect().top,
			);
			await expect(rowTop()).toBe(rowTopBefore);
		},
	};
