import type { Meta, StoryObj } from "@storybook/react-vite";
import { useNotificationStore } from "renderer/stores/notifications";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	BILLING_PROJECT,
	BILLING_PROJECT_WITH_FOLDERS,
	TAX_ROUNDING,
	WEBHOOK_RETRIES,
} from "../../fixtures";
import { BulkActionsStory } from "../../storybook/BulkActionsStory";
import { prepareSidebarStory } from "../../storybook/prepareSidebarStory";
import { UNREACHABLE } from "../DashboardSidebarGithubNotice/fixtures";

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
			toolbar.getByRole("button", { name: "Archive selected workspaces" }),
		).toBeVisible();
		await expect(
			toolbar.queryByRole("button", { name: "Delete selected workspaces" }),
		).not.toBeInTheDocument();
	},
};

export const PrUpdatesPausedDuringSelection: Story = {
	args: { githubStatus: UNREACHABLE },
	play: async ({ canvasElement }) => {
		const toolbar = await selectRows(canvasElement, [
			"Retry failed invoice webhooks",
		]);
		await userEvent.click(
			toolbar.getByRole("button", { name: "PR updates paused" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("dialog")).toBeVisible(),
		);
		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(within(document.body).queryByRole("dialog")).toBeNull(),
		);
		await expect(toolbar.getByText("1 workspace")).toBeVisible();
	},
};

export const CloudWorkspaceSelected: Story = {
	play: async ({ canvasElement }) => {
		const toolbar = await selectRows(canvasElement, [
			"Move ledger to the new schema",
		]);
		await expect(toolbar.getByText("1 workspace")).toBeVisible();
		await expect(
			toolbar.getByRole("button", { name: "Archive selected workspaces" }),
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

async function openRowMenu(canvasElement: HTMLElement, name: string) {
	await userEvent.pointer({
		keys: "[MouseRight]",
		target: within(canvasElement).getByText(name),
	});
	return within(await within(document.body).findByRole("menu"));
}

export const MarkingTheSelectionUnreadThenRead: Story = {
	play: async ({ canvasElement }) => {
		const names = [WEBHOOK_RETRIES.name, TAX_ROUNDING.name];
		const toolbar = await selectRows(canvasElement, names);
		const unreadIds = () =>
			Object.keys(useNotificationStore.getState().manualUnread).sort();

		let menu = await openRowMenu(canvasElement, TAX_ROUNDING.name);
		await userEvent.click(
			menu.getByRole("menuitem", { name: "Mark as Unread" }),
		);
		await waitFor(() =>
			expect(unreadIds()).toEqual([WEBHOOK_RETRIES.id, TAX_ROUNDING.id].sort()),
		);

		await waitFor(() =>
			expect(document.querySelector('[role="menu"]')).toBeNull(),
		);
		menu = await openRowMenu(canvasElement, TAX_ROUNDING.name);
		await expect(
			menu.queryByRole("menuitem", { name: "Mark as Unread" }),
		).not.toBeInTheDocument();
		await userEvent.click(menu.getByRole("menuitem", { name: "Mark as Read" }));
		await waitFor(() => expect(unreadIds()).toEqual([]));
		await expect(toolbar.getByText("2 workspaces")).toBeVisible();
	},
};
