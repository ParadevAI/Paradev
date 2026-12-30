import type { Meta, StoryObj } from "@storybook/react-vite";
import { offlineHost } from "renderer/lib/storybook/storyOfflineHost";
import { expect, fn, userEvent, within } from "storybook/test";
import type { ShipActions } from "../../hooks/useShipActions";
import { workspaceId } from "../storybook/fixtures";
import { WorkspaceSidebarFrame } from "../storybook/WorkspaceSidebarFrame";
import { CreatePrForm } from "./CreatePrForm";

const actions = {
	workspaceId,
	prTitle: "Add keyboard shortcuts to the command menu",
	editPrTitle: fn(),
	prBody: "- Add the shortcut registry\n- Add keyboard shortcuts",
	setPrBody: fn(),
	prDraft: false,
	setPrDraft: fn(),
	createPr: fn(),
	hasCommitsAhead: true,
	isShipping: false,
} as Partial<ShipActions> as ShipActions;

const meta = {
	component: CreatePrForm,
	args: { actions },
	decorators: [
		(Story) => (
			<WorkspaceSidebarFrame width={384}>
				<div className="p-3">
					<Story />
				</div>
			</WorkspaceSidebarFrame>
		),
		offlineHost,
	],
} satisfies Meta<typeof CreatePrForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", {
				name: "Create pull request",
			}),
		).toBeEnabled();
	},
};
export const Draft: Story = {
	args: { actions: { ...actions, prDraft: true } },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", {
				name: "Create draft pull request",
			}),
		).toBeEnabled();
	},
};
export const Creating: Story = {
	args: { actions: { ...actions, isShipping: true } },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", { name: "main" }),
		).toBeDisabled();
	},
};
// The frame never answers git.setBaseBranch, so the save stays pending.
export const SavingBaseBranch: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByRole("button", { name: "main" }));
		const list = await within(document.body).findByRole("dialog");
		await userEvent.click(
			await within(list).findByRole("button", { name: "main" }),
		);
		await expect(
			canvas.getByRole("button", { name: "Create pull request" }),
		).toBeDisabled();
	},
};
