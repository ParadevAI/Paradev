import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { withUpgradeAction } from "renderer/lib/storybook/StoryUpgradeAction";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { EnvironmentMachineSize } from "./EnvironmentMachineSize";

const meta = {
	component: EnvironmentMachineSize,
	args: {
		id: "machine-size",
		className: "w-72",
		machineSize: "large",
		disabled: false,
		onChange: fn(),
	},
	parameters: { sizes: ["small", "medium", "large"] },
	decorators: [
		(Story, { parameters }) => (
			<StoryCloudTrpcProvider
				answers={{
					"cloudWorkspace.machineSizes": () => ({
						defaultSize: "large",
						sizes: (parameters.sizes as string[]).map((name) => ({ name })),
					}),
				}}
			>
				<StoryRouter>
					<Story />
				</StoryRouter>
			</StoryCloudTrpcProvider>
		),
	],
} satisfies Meta<typeof EnvironmentMachineSize>;

export default meta;
type Story = StoryObj<typeof meta>;

async function open(canvasElement: HTMLElement) {
	await userEvent.click(await within(canvasElement).findByRole("combobox"));
	const list = await within(document.body).findByRole("listbox");
	await waitFor(() => expect(list).toBeVisible());
	return within(list);
}

export const BiggerSizesNeedAnUpgrade: Story = {
	play: async ({ args, canvasElement }) => {
		const list = await open(canvasElement);
		await userEvent.click(
			list.getByRole("option", { name: "Upgrade for bigger machines" }),
		);
		await expect(args.onChange).not.toHaveBeenCalled();
		await userEvent.click(within(canvasElement).getByRole("combobox"));
	},
};

export const SavedSizeNotOnPlan: Story = {
	args: { machineSize: "2xlarge" },
	play: async ({ canvasElement }) => {
		const list = await open(canvasElement);
		await expect(
			list.getByRole("option", { name: "2xlarge (not on your plan)" }),
		).toHaveAttribute("aria-disabled", "true");
	},
};

export const EverySizeIncluded: Story = {
	parameters: { sizes: ["small", "medium", "large", "xlarge", "2xlarge"] },
	decorators: [withUpgradeAction({ kind: "contact" })],
	play: async ({ canvasElement }) => {
		const list = await open(canvasElement);
		await expect(list.queryByRole("option", { name: /Upgrade/ })).toBeNull();
	},
};
