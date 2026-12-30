import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { Dialog, DialogContent } from "@superset/ui/dialog";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { withUpgradeAction } from "renderer/lib/storybook/StoryUpgradeAction";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PickRepositoriesStep } from "./PickRepositoriesStep";

const INSTALLATION = {
	id: "installation-1",
	installationId: "51234",
	accountLogin: "acme-labs",
	accountType: "Organization",
};

function repository(name: string) {
	return { id: `repository-${name}`, name, fullName: `acme-labs/${name}` };
}

const SEVERAL = ["web", "api", "design-system", "infra", "mobile"].map(
	repository,
);

const withRepositories: Decorator = (Story, { parameters }) => {
	const list = parameters.repositories ?? SEVERAL;
	return (
		<StoryCloudTrpcProvider
			answers={{ "integration.github.listRepositories": () => list }}
		>
			<StoryRouter>
				<Dialog open>
					<DialogContent className="flex flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[480px]">
						<Story />
					</DialogContent>
				</Dialog>
			</StoryRouter>
		</StoryCloudTrpcProvider>
	);
};

const dialog = () => within(document.body);

async function expectVisible(text: string | RegExp) {
	const element = await dialog().findByText(text);
	await waitFor(() => expect(element).toBeVisible());
}

async function pick(fullName: string) {
	await userEvent.click(
		await dialog().findByRole("option", { name: new RegExp(fullName) }),
	);
}

const meta = {
	component: PickRepositoriesStep,
	args: {
		organizationId: "00000000-0000-4000-8000-000000000001",
		installation: INSTALLATION,
		isStarting: false,
		reachedLimit: null,
		onManageEnvironments: fn(),
		onUpgrade: fn(),
		onSetUp: fn(),
		onSave: fn(),
		onCancel: fn(),
	},
	decorators: [withRepositories],
} satisfies Meta<typeof PickRepositoriesStep>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NothingSelected: Story = {
	play: async () => {
		await expectVisible("Select at least one repository");
		await expect(
			dialog().getByRole("button", { name: "Set up with agent" }),
		).toBeDisabled();
	},
};

export const OnlyOneRepositoryShared: Story = {
	parameters: { repositories: [repository("hidden-gems")] },
	play: async () => {
		await expectVisible(/can see only 1 repository/);
	},
};

export const NoRepositoriesShared: Story = {
	parameters: { repositories: [] },
	play: async () => {
		await expectVisible(/cannot see any repositories/);
	},
};

export const PrimaryChosenInline: Story = {
	play: async ({ args }) => {
		await pick("acme-labs/web");
		await pick("acme-labs/api");
		await userEvent.click(
			dialog().getByRole("button", { name: "Make primary" }),
		);
		await userEvent.click(
			dialog().getByRole("button", { name: "Set up with agent" }),
		);
		await expect(args.onSetUp).toHaveBeenCalledWith([
			expect.objectContaining({ fullName: "acme-labs/api" }),
			expect.objectContaining({ fullName: "acme-labs/web" }),
		]);
	},
};

export const SaveWithoutSetup: Story = {
	play: async ({ args }) => {
		await pick("acme-labs/infra");
		await userEvent.click(
			dialog().getByRole("button", { name: "More ways to create" }),
		);
		const save = await dialog().findByRole("menuitem", {
			name: /Save without setup/,
		});
		await waitFor(() => expect(save).toBeVisible());
		await userEvent.click(save);
		await expect(args.onSave).toHaveBeenCalledWith([
			expect.objectContaining({ fullName: "acme-labs/infra" }),
		]);
		await expect(args.onSetUp).not.toHaveBeenCalled();
	},
};

export const PlanLimitReached: Story = {
	args: { reachedLimit: { used: 3, limit: 3 } },
	play: async ({ args }) => {
		await expectVisible(/Your plan includes 3 environments/);
		await expect(
			dialog().queryByRole("button", { name: "Set up with agent" }),
		).toBeNull();
		await userEvent.click(
			dialog().getByRole("button", { name: "Manage environments" }),
		);
		await expect(args.onManageEnvironments).toHaveBeenCalled();
		await userEvent.click(
			dialog().getByRole("link", { name: "Upgrade to Team" }),
		);
		await expect(args.onUpgrade).toHaveBeenCalled();
	},
};

export const PlanExcludesEnvironments: Story = {
	args: { reachedLimit: { used: 0, limit: 0 } },
	decorators: [
		withUpgradeAction({ kind: "upgrade", planName: "Pro", inApp: true }),
	],
	play: async () => {
		await expectVisible("Your plan does not include cloud environments.");
		await expect(
			dialog().queryByRole("button", { name: "Manage environments" }),
		).toBeNull();
	},
};
