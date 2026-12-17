import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Dev } from "@superset/chats-core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { DevPluginsDialogView } from "./DevPluginsDialogView";

const INSTALLED = [
	{ name: "autumn", displayName: "Autumn", accounts: ["Paradev"] },
	{ name: "circleback", displayName: "Circleback", accounts: [] },
	{ name: "exa", displayName: "Exa", accounts: [] },
	{ name: "github", displayName: "GitHub", accounts: ["priya-nair"] },
	{ name: "linear", displayName: "Linear", accounts: ["priya@paradev.com"] },
	{ name: "notion", displayName: "Notion", accounts: ["priya@paradev.com"] },
	{ name: "sentry", displayName: "Sentry", accounts: ["paradev"] },
	{ name: "slack", displayName: "Slack", accounts: ["Paradev"] },
];

const ALL_NAMES = INSTALLED.map((plugin) => plugin.name);

const DEV: Dev = {
	id: "dev_scout",
	kind: "personal",
	name: "Scout",
	color: "#7C5CFF",
	ownerId: "user_priya",
	description: "Your personal Dev",
	paradevAccess: true,
	plugins: ["github", "linear"],
};

const selectAll = async () => {
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return within(dialog).getByRole("checkbox", { name: "Select all" });
};

const save = () =>
	userEvent.click(within(document.body).getByRole("button", { name: "Save" }));

const meta = {
	component: DevPluginsDialogView,
	args: {
		dev: DEV,
		installed: INSTALLED,
		hasLoadError: false,
		onRetryLoad: fn(),
		onGetMorePlugins: fn(),
		onOpenChange: fn(),
		onSave: fn(async () => true),
	},
} satisfies Meta<typeof DevPluginsDialogView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SomeOn: Story = {
	play: async () => {
		await expect(await selectAll()).toHaveAttribute("aria-checked", "mixed");
	},
};

export const AllOn: Story = {
	args: { dev: { ...DEV, plugins: ALL_NAMES } },
	play: async () => {
		await expect(await selectAll()).toBeChecked();
	},
};

export const NoneOn: Story = {
	args: { dev: { ...DEV, paradevAccess: false, plugins: [] } },
	play: async () => {
		await expect(await selectAll()).not.toBeChecked();
	},
};

export const SelectsAllFromSome: Story = {
	play: async ({ args }) => {
		await userEvent.click(await selectAll());
		await save();
		await waitFor(() =>
			expect(args.onSave).toHaveBeenCalledWith({
				paradevAccess: true,
				plugins: ALL_NAMES,
			}),
		);
	},
};

export const ClearsAllWhenAllOn: Story = {
	args: { dev: { ...DEV, plugins: ALL_NAMES } },
	play: async ({ args }) => {
		await userEvent.click(await selectAll());
		await save();
		await waitFor(() =>
			expect(args.onSave).toHaveBeenCalledWith({
				paradevAccess: false,
				plugins: [],
			}),
		);
	},
};

export const Loading: Story = {
	args: { installed: undefined },
	play: async () => {
		await expect(await selectAll()).toBeDisabled();
	},
};

export const LoadFailed: Story = {
	args: { installed: undefined, hasLoadError: true },
};
