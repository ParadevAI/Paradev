import type { Meta, StoryObj } from "@storybook/react-vite";
import { useNotificationStore } from "renderer/stores/notifications";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	BILLING_PROJECT,
	BILLING_PROJECT_WITH_FOLDERS,
	TAX_ROUNDING,
	WEBHOOK_RETRIES,
} from "../../../../fixtures";
import { prepareSidebarStory } from "../../../../storybook/prepareSidebarStory";
import { WorkspaceSelectionStory } from "../../../../storybook/WorkspaceSelectionStory";

const meta = {
	component: WorkspaceSelectionStory,
	beforeEach: prepareSidebarStory,
	args: { project: BILLING_PROJECT, headerLabel: "Projects" },
} satisfies Meta<typeof WorkspaceSelectionStory>;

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
}

async function openRowMenu(canvasElement: HTMLElement, name: string) {
	await waitFor(() =>
		expect(document.querySelector('[role="menu"]')).toBeNull(),
	);
	await userEvent.pointer({
		keys: "[MouseRight]",
		target: within(canvasElement).getByText(name),
	});
	return within(await within(document.body).findByRole("menu"));
}

export const TwoLocalWorkspacesSelected: Story = {
	play: async ({ canvasElement }) => {
		await selectRows(canvasElement, [WEBHOOK_RETRIES.name, TAX_ROUNDING.name]);
		await expect(
			within(canvasElement).queryByRole("toolbar"),
		).not.toBeInTheDocument();
		await expect(
			within(canvasElement).getByRole("button", { name: "Projects" }),
		).toBeVisible();

		const menu = await openRowMenu(canvasElement, TAX_ROUNDING.name);
		await expect(menu.getByRole("menuitem", { name: "Pin 2" })).toBeVisible();
		await expect(
			menu.getByRole("menuitem", { name: "Delete 2 Workspaces" }),
		).toBeVisible();
		await expect(
			menu.queryByRole("menuitem", { name: "Ungroup" }),
		).not.toBeInTheDocument();
		await expect(
			menu.queryByRole("menuitem", { name: /Archive/ }),
		).not.toBeInTheDocument();
	},
};

export const CloudWorkspaceInTheSelection: Story = {
	play: async ({ canvasElement }) => {
		await selectRows(canvasElement, [
			"Move ledger to the new schema",
			TAX_ROUNDING.name,
		]);
		const menu = await openRowMenu(canvasElement, TAX_ROUNDING.name);
		await expect(
			menu.getByRole("menuitem", { name: "Archive 1 Cloud Workspace" }),
		).toBeVisible();
		await expect(
			menu.getByRole("menuitem", { name: "Delete 1 Workspace" }),
		).toBeVisible();
	},
};

export const WorkspaceInAFolderInTheSelection: Story = {
	args: { project: BILLING_PROJECT_WITH_FOLDERS },
	play: async ({ canvasElement }) => {
		await selectRows(canvasElement, [
			"Dunning email templates",
			WEBHOOK_RETRIES.name,
		]);
		const menu = await openRowMenu(canvasElement, WEBHOOK_RETRIES.name);
		await expect(menu.getByRole("menuitem", { name: "Ungroup" })).toBeVisible();
	},
};

export const ClearingTheSelectionFromTheMenu: Story = {
	play: async ({ canvasElement }) => {
		await selectRows(canvasElement, [WEBHOOK_RETRIES.name, TAX_ROUNDING.name]);
		const menu = await openRowMenu(canvasElement, TAX_ROUNDING.name);
		await userEvent.click(
			menu.getByRole("menuitem", { name: "Clear Selection" }),
		);
		const single = await openRowMenu(canvasElement, TAX_ROUNDING.name);
		await waitFor(() =>
			expect(single.getByRole("menuitem", { name: "Rename" })).toBeVisible(),
		);
	},
};

export const MarkingTheSelectionUnreadThenRead: Story = {
	play: async ({ canvasElement }) => {
		await selectRows(canvasElement, [WEBHOOK_RETRIES.name, TAX_ROUNDING.name]);
		const unreadIds = () =>
			Object.keys(useNotificationStore.getState().manualUnread).sort();

		let menu = await openRowMenu(canvasElement, TAX_ROUNDING.name);
		await userEvent.click(
			menu.getByRole("menuitem", { name: "Mark as Unread" }),
		);
		await waitFor(() =>
			expect(unreadIds()).toEqual([WEBHOOK_RETRIES.id, TAX_ROUNDING.id].sort()),
		);

		menu = await openRowMenu(canvasElement, TAX_ROUNDING.name);
		await expect(
			menu.queryByRole("menuitem", { name: "Mark as Unread" }),
		).not.toBeInTheDocument();
		await userEvent.click(menu.getByRole("menuitem", { name: "Mark as Read" }));
		await waitFor(() => expect(unreadIds()).toEqual([]));

		menu = await openRowMenu(canvasElement, TAX_ROUNDING.name);
		await waitFor(() =>
			expect(menu.getByRole("menuitem", { name: "Pin 2" })).toBeVisible(),
		);
	},
};
