import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { PRO_FEATURES } from "./constants";
import { ProFeaturesDialog } from "./ProFeaturesDialog";

const meta = {
	title: "Pro features dialog",
	component: ProFeaturesDialog,
	args: {
		open: true,
		onOpenChange: () => {},
		selectedFeatureId: "remote-access",
		highlightedFeatureId: "remote-access",
		onSelectFeature: () => {},
		onUpgrade: () => {},
	},
	render: (args) => {
		const [selectedFeatureId, setSelectedFeatureId] = useState(
			args.selectedFeatureId,
		);
		return (
			<ProFeaturesDialog
				{...args}
				selectedFeatureId={selectedFeatureId}
				onSelectFeature={setSelectedFeatureId}
			/>
		);
	},
} satisfies Meta<typeof ProFeaturesDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const backgrounds = async () => {
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() =>
		expect(dialog.querySelectorAll("canvas").length).toBeGreaterThan(0),
	);
	return { dialog, count: () => dialog.querySelectorAll("canvas").length };
};

export const RemoteAccess: Story = {
	play: async () => {
		const { count } = await backgrounds();
		await expect(count()).toBe(1);
	},
};

export const SwitchFeature: Story = {
	play: async () => {
		const { dialog, count } = await backgrounds();
		await userEvent.click(
			within(dialog).getByRole("button", { name: /Tasks/ }),
		);
		await waitFor(() => expect(count()).toBe(1));
		await expect(within(dialog).getByText("My Tasks")).toBeVisible();
	},
};

export const SwitchTwiceQuickly: Story = {
	play: async () => {
		const { dialog, count } = await backgrounds();
		const list = within(dialog);
		await userEvent.click(list.getByRole("button", { name: /Tasks/ }));
		await userEvent.click(list.getByRole("button", { name: /Automations/ }));
		await expect(count()).toBe(3);
		await waitFor(() => expect(count()).toBe(1));
	},
};

export const MobileApp: Story = {
	args: {
		selectedFeatureId: "mobile-app",
		highlightedFeatureId: PRO_FEATURES[0]?.id ?? "mobile-app",
	},
};
