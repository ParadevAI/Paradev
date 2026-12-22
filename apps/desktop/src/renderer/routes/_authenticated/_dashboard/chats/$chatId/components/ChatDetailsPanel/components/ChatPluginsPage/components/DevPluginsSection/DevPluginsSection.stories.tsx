import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { PluginAccess } from "./components/DevPluginPicker";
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
		onSave: fn(async (_patch: PluginAccess) => true),
	},
} satisfies Meta<typeof DevPluginsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Editable: Story = {
	render: (args) => {
		const [dev, setDev] = useState(args.dev);
		return (
			<DevPluginsSection
				{...args}
				dev={dev}
				onSave={async (patch) => {
					setDev({ ...dev, ...patch });
					return args.onSave(patch);
				}}
			/>
		);
	},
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

/** The Dev's plugins change on another device while the section is open. */
export const ChangedElsewhere: Story = {
	render: (args) => {
		const [dev, setDev] = useState(args.dev);
		return (
			<>
				<DevPluginsSection {...args} dev={dev} />
				<button
					type="button"
					onClick={() => setDev({ ...dev, plugins: ["slack"] })}
				>
					Change on another device
				</button>
			</>
		);
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Change on another device" }),
		);
		await userEvent.click(canvas.getByRole("switch", { name: /Notion/ }));
		await expect(args.onSave).toHaveBeenCalledWith({
			paradevAccess: true,
			plugins: ["slack", "notion"],
		});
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
