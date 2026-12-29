import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { Dialog, DialogContent } from "@superset/ui/dialog";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { TeamComparison } from "renderer/routes/_authenticated/components/CloudTeamOffer/components/TeamComparison";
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
		<StoryRouter>
			<StoryCloudTrpcProvider
				answers={{ "integration.github.listRepositories": () => list }}
			>
				<Dialog open>
					<DialogContent className="flex flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[480px]">
						<Story />
					</DialogContent>
				</Dialog>
			</StoryCloudTrpcProvider>
		</StoryRouter>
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
	args: { reachedLimit: 3 },
	play: async ({ args }) => {
		await expectVisible("Limit of 3 environments reached");
		await expect(
			dialog().queryByRole("button", { name: "Set up with agent" }),
		).toBeNull();
		await userEvent.click(
			dialog().getByRole("button", { name: "Manage environments" }),
		);
		await expect(args.onManageEnvironments).toHaveBeenCalled();
	},
};

export const PlanExcludesEnvironments: Story = {
	args: { reachedLimit: 0 },
	play: async ({ args }) => {
		await expectVisible("Not included in your plan");
		await userEvent.click(dialog().getByRole("button", { name: "Upgrade" }));
		await expect(args.onUpgrade).toHaveBeenCalled();
	},
};

export const ProEnvironmentLimit: Story = {
	args: { reachedLimit: 2 },
	render: (args) => (
		<PickRepositoriesStep
			{...args}
			limitOffer={
				<TeamComparison
					benefit={{ kind: "environments", count: 5 }}
					onCompare={args.onUpgrade}
				/>
			}
		/>
	),
	play: async ({ args }) => {
		await expectVisible("Team supports up to 5 environments.");
		await expect(
			dialog().getByRole("button", { name: "Manage environments" }),
		).toBeVisible();
		await userEvent.click(
			dialog().getByRole("link", { name: "Compare plans" }),
		);
		await expect(args.onUpgrade).toHaveBeenCalledOnce();
		await expect(args.onSave).not.toHaveBeenCalled();
	},
};
