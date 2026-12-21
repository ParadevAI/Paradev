import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { DevPluginsSection } from "./DevPluginsSection";
import { INSTALLED, OWN_DEV } from "./fixtures";

const meta = {
	component: DevPluginsSection,
	decorators: [
		(Story) => (
			<div className="w-80 bg-background px-4 py-6">
				<Story />
			</div>
		),
	],
	args: {
		dev: OWN_DEV,
		named: false,
		installed: INSTALLED,
		hasLoadError: false,
		onRetryLoad: fn(),
		onGetMorePlugins: fn(),
		onSave: fn(async () => true),
	},
} satisfies Meta<typeof DevPluginsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Editable: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("heading")).toBeNull();
		await expect(canvas.queryByRole("button", { name: "Manage" })).toBeNull();
		const notion = canvas.getByRole("switch", { name: /Notion/ });
		await userEvent.click(notion);
		await expect(args.onSave).toHaveBeenCalledWith({
			paradevAccess: true,
			plugins: ["github", "linear", "notion"],
		});
		await waitFor(() => expect(notion).toBeChecked());
	},
};

export const SaveFails: Story = {
	args: { onSave: fn(async () => false) },
	play: async ({ canvasElement }) => {
		const github = within(canvasElement).getByRole("switch", {
			name: /GitHub/,
		});
		await userEvent.click(github);
		await waitFor(() => expect(github).toBeChecked());
	},
};

const NOT_MINE = {
	...OWN_DEV,
	ownerId: "person-mateo",
	paradevAccess: undefined,
	plugins: undefined,
};

export const ReadOnly: Story = {
	args: {
		dev: { ...NOT_MINE, pluginNames: ["linear", "github"] },
		named: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("heading", { name: "Relay" })).toBeVisible();
		await expect(
			canvas.getAllByRole("listitem").map((item) => item.textContent),
		).toEqual(["Linear", "GitHub"]);
		await expect(
			canvas.getByText("Only Relay's owner can change these."),
		).toBeVisible();
		await expect(canvas.queryByRole("switch")).toBeNull();
		await expect(canvas.queryByRole("checkbox")).toBeNull();
	},
};

export const ReadOnlyWithNone: Story = {
	args: { dev: { ...NOT_MINE, pluginNames: [] }, named: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Relay uses no plugins yet.")).toBeVisible();
		await expect(canvas.queryByRole("list")).toBeNull();
	},
};

export const ReadOnlyFromAnOlderServer: Story = {
	args: { dev: NOT_MINE, named: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Only Relay's owner can see and change what it uses.",
			),
		).toBeVisible();
	},
};

export const Empty: Story = {
	args: { dev: { ...OWN_DEV, paradevAccess: false, plugins: [] } },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		for (const item of canvas.getAllByRole("switch")) {
			await expect(item).not.toBeChecked();
		}
		await userEvent.click(
			canvas.getByRole("button", { name: "Get more plugins" }),
		);
		await expect(args.onGetMorePlugins).toHaveBeenCalledOnce();
	},
};
