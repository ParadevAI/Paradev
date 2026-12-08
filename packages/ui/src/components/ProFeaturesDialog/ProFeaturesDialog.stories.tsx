import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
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

export const CloudWorkspaces: Story = {
	args: {
		selectedFeatureId: "cloud-workspaces",
		highlightedFeatureId: "cloud-workspaces",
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

const fadeStarted = (layer: HTMLElement) =>
	new Promise<void>((resolve) =>
		layer.addEventListener("transitionstart", () => resolve(), {
			once: true,
		}),
	);

const firstLayer = (dialog: HTMLElement) => {
	const layer = dialog
		.querySelector("canvas")
		?.closest<HTMLElement>(".transition-opacity");
	if (!layer) throw new Error("Background layer missing");
	return layer;
};

export const SwitchTwiceQuickly: Story = {
	play: async () => {
		const { dialog, count } = await backgrounds();
		const list = within(dialog);
		const started = fadeStarted(firstLayer(dialog));
		await userEvent.click(list.getByRole("button", { name: /Tasks/ }));
		await started;
		fireEvent.click(list.getByRole("button", { name: /Automations/ }));
		await waitFor(() => expect(count()).toBe(3));
		await waitFor(() => expect(count()).toBe(1));
	},
};

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const reducedMotion = { matches: false, listeners: new Set<() => void>() };

export const ReducedMotionMidFade: Story = {
	beforeEach: () => {
		const real = window.matchMedia;
		reducedMotion.matches = false;
		window.matchMedia = (query: string) =>
			query === REDUCED_MOTION
				? ({
						media: query,
						get matches() {
							return reducedMotion.matches;
						},
						addEventListener: (_: string, listener: () => void) =>
							reducedMotion.listeners.add(listener),
						removeEventListener: (_: string, listener: () => void) =>
							reducedMotion.listeners.delete(listener),
					} as unknown as MediaQueryList)
				: real.call(window, query);
		return () => {
			window.matchMedia = real;
			reducedMotion.listeners.clear();
		};
	},
	play: async () => {
		const { dialog, count } = await backgrounds();
		const leaving = firstLayer(dialog);
		const started = fadeStarted(leaving);
		fireEvent.click(within(dialog).getByRole("button", { name: /Tasks/ }));
		await started;
		leaving.style.transition = "none";
		reducedMotion.matches = true;
		for (const listener of reducedMotion.listeners) listener();
		await waitFor(() => expect(count()).toBe(1));
	},
};

export const MobileApp: Story = {
	args: {
		selectedFeatureId: "mobile-app",
		highlightedFeatureId: PRO_FEATURES[0]?.id ?? "mobile-app",
	},
};
