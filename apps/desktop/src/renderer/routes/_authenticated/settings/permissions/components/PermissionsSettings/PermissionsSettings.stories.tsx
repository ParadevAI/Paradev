import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, within } from "storybook/test";
import { PermissionsSettings } from "./PermissionsSettings";

function withStatus(answer: () => unknown) {
	return (Story: () => React.ReactNode) => (
		<StoryElectronTrpcProvider
			answers={{
				"permissions.getStatus": answer,
				"permissions.getNotificationAuthorization": () => "denied",
			}}
		>
			<Story />
		</StoryElectronTrpcProvider>
	);
}

function badgeOf(canvasElement: HTMLElement, label: string) {
	const row = within(canvasElement)
		.getByText(label)
		.closest("div.flex.items-center.justify-between");
	if (!(row instanceof HTMLElement)) throw new Error(`Expected ${label} row`);
	return within(row).getByText(/^(Granted|Not granted|Unknown)$/);
}

const meta = {
	component: PermissionsSettings,
} satisfies Meta<typeof PermissionsSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Granted: Story = {
	decorators: [
		withStatus(() => ({
			fullDiskAccess: true,
			accessibility: true,
			microphone: true,
		})),
	],
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("Full Disk Access");
		await expect(badgeOf(canvasElement, "Full Disk Access")).toHaveTextContent(
			"Granted",
		);
		await expect(badgeOf(canvasElement, "Automation")).toHaveTextContent(
			"Unknown",
		);
	},
};

export const NotGranted: Story = {
	decorators: [
		withStatus(() => ({
			fullDiskAccess: false,
			accessibility: false,
			microphone: true,
		})),
	],
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("Accessibility");
		await expect(badgeOf(canvasElement, "Accessibility")).toHaveTextContent(
			"Not granted",
		);
		await expect(badgeOf(canvasElement, "Microphone")).toHaveTextContent(
			"Granted",
		);
		await within(canvasElement).findByText("Notifications");
		await expect(badgeOf(canvasElement, "Notifications")).toHaveTextContent(
			"Not granted",
		);
	},
};

export const Loading: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", { name: "Open settings" }),
		).toBeNull();
	},
};

export const StatusFailed: Story = {
	decorators: [
		withStatus(() => {
			throw new Error("Permission check failed");
		}),
	],
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("Full Disk Access");
		await expect(badgeOf(canvasElement, "Full Disk Access")).toHaveTextContent(
			"Unknown",
		);
	},
};

export const Narrow: Story = {
	decorators: [
		withStatus(() => ({
			fullDiskAccess: false,
			accessibility: true,
			microphone: false,
		})),
		(Story) => <div className="w-[420px]">{Story()}</div>,
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Full Disk Access");
		for (const button of canvas.getAllByRole("button", {
			name: "Open settings",
		})) {
			await expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth);
		}
		for (const label of [
			"Full Disk Access",
			"Accessibility",
			"Local Network",
		]) {
			const element = canvas.getByText(label);
			await expect(element.scrollWidth).toBeLessThanOrEqual(
				element.clientWidth,
			);
		}
	},
};
