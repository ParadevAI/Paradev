import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, waitFor, within } from "storybook/test";
import { MobileSettings } from "./MobileSettings";

const STORY_ORGANIZATION_ID = "story-organization";

function withPlan(plan?: "pro" | "free") {
	return (Story: () => React.ReactNode) => (
		<StoryCloudTrpcProvider
			answers={
				plan
					? {
							"billing.activePlan": () => ({
								organizationId: STORY_ORGANIZATION_ID,
								plan,
								status: "active",
							}),
						}
					: {}
			}
		>
			<StoryElectronTrpcProvider
				answers={{ "settings.getExposeHostServiceViaRelay": () => false }}
			>
				<Story />
			</StoryElectronTrpcProvider>
		</StoryCloudTrpcProvider>
	);
}

const meta = {
	component: MobileSettings,
} satisfies Meta<typeof MobileSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pro: Story = {
	decorators: [withPlan("pro")],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Install on your phone"),
		).toBeVisible();
		await waitFor(() => expect(canvas.getByRole("switch")).toBeEnabled());
	},
};

export const Free: Story = {
	decorators: [withPlan("free")],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", { name: "Upgrade to Pro" }),
		).toBeVisible();
		await expect(canvas.queryByRole("switch")).toBeNull();
	},
};

export const Loading: Story = {
	decorators: [withPlan()],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText("Install on your phone")).toBeNull();
		await expect(
			canvas.queryByRole("button", { name: "Upgrade to Pro" }),
		).toBeNull();
	},
};

export const ProNarrow: Story = {
	decorators: [
		withPlan("pro"),
		(Story) => <div className="w-[360px]">{Story()}</div>,
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const steps = [
			await canvas.findByText("Install on your phone"),
			canvas.getByText("Connect this computer"),
		];
		for (const step of steps) {
			await expect(step.scrollWidth).toBeLessThanOrEqual(step.clientWidth);
		}
		const hint = canvas.getByText(/Scan the QR code/);
		const frame = canvasElement.firstElementChild as HTMLElement;
		await expect(hint.getBoundingClientRect().right).toBeLessThanOrEqual(
			frame.getBoundingClientRect().right,
		);
	},
};
