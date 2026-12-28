import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { SaveAsEnvironmentDialog } from "./SaveAsEnvironmentDialog";

const PREVIEW = {
	name: "web",
	scope: "organization",
	repositories: [
		{ id: "repository-web", fullName: "acme-labs/web" },
		{ id: "repository-api", fullName: "acme-labs/api" },
	],
};

const meta = {
	component: SaveAsEnvironmentDialog,
	args: {
		cloudWorkspaceId: "00000000-0000-4000-8000-000000000001",
		open: true,
		onOpenChange: fn(),
	},
	parameters: { usage: { used: 2, limit: 5 } },
	decorators: [
		(Story, { parameters }) => (
			<StoryCloudTrpcProvider
				answers={{
					"environment.promotePreview": () => PREVIEW,
					"billing.environmentUsage": () => parameters.usage,
				}}
			>
				<StoryRouter>
					<Story />
				</StoryRouter>
			</StoryCloudTrpcProvider>
		),
	],
} satisfies Meta<typeof SaveAsEnvironmentDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const dialog = () => within(document.body);

export const Typical: Story = {
	play: async () => {
		await dialog().findByText("acme-labs/api");
		await waitFor(() =>
			expect(
				dialog().getByRole("button", { name: "Save environment" }),
			).toBeEnabled(),
		);
	},
};

export const AtPlanLimit: Story = {
	parameters: { usage: { used: 5, limit: 5 } },
	play: async ({ args }) => {
		await dialog().findByText("acme-labs/api");
		const upgrade = await dialog().findByRole("link", {
			name: "Upgrade to Team",
		});
		await expect(
			dialog().getByRole("button", { name: "Save environment" }),
		).toBeDisabled();
		await userEvent.click(upgrade);
		await expect(args.onOpenChange).toHaveBeenCalledWith(false);
	},
};
