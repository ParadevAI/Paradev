import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ContextType } from "react";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { withUpgradeAction } from "renderer/lib/storybook/StoryUpgradeAction";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { expect, waitFor, within } from "storybook/test";
import { EnvironmentsSettings } from "./EnvironmentsSettings";

interface StoryEnvironment {
	id: string;
	name: string;
	scope: "organization" | "personal";
	sourceRef: string;
	repositories: { fullName: string }[];
}

const LOCAL_HOST = {
	machineId: "story-machine",
	activeHostUrl: null,
	activeOrganizationId: "story-organization",
	activeOrganizationName: "Acme",
	hostServiceStatus: "running",
	waitForHostReady: async () => null,
} satisfies ContextType<typeof LocalHostServiceContext>;

const ENVIRONMENTS: StoryEnvironment[] = [
	{
		id: "3f9a1c2e-5b7d-4e8f-9a0b-1c2d3e4f5a6b",
		name: "Web app",
		scope: "organization",
		sourceRef: "main",
		repositories: [
			{ fullName: "acme/web" },
			{ fullName: "acme/design-system" },
		],
	},
	{
		id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f",
		name: "Data pipeline",
		scope: "personal",
		sourceRef: "release/2026-12",
		repositories: [],
	},
];

const LONG_ENVIRONMENTS: StoryEnvironment[] = Array.from(
	{ length: 12 },
	(_, index) => ({
		id: `0e1f2a3b-4c5d-4e6f-8a7b-${String(index).padStart(12, "0")}`,
		name:
			index === 0
				? "Customer analytics warehouse with nightly backfills and the full staging data set for the platform team"
				: `Platform service ${index + 1}`,
		scope: index === 0 ? "personal" : "organization",
		sourceRef:
			"feature/maximilian/very-long-branch-name-for-the-new-billing-export-and-the-invoice-reconciliation-job",
		repositories:
			index % 2 === 0
				? []
				: [
						{
							fullName:
								"acme-platform-infrastructure/customer-analytics-warehouse",
						},
						{ fullName: "acme-platform-infrastructure/billing-export-service" },
					],
	}),
);

function cloudAnswers({
	environments = ENVIRONMENTS,
	usage = { used: 2, limit: 10 },
}: {
	environments?: StoryEnvironment[];
	usage?: { used: number; limit: number | null } | null;
} = {}): StoryCloudAnswers {
	return {
		"environment.list": () => environments,
		"billing.environmentUsage": () => usage,
	};
}

const meta = {
	component: EnvironmentsSettings,
	parameters: { cloud: cloudAnswers() },
	decorators: [
		(Story, { parameters }) => (
			<StoryCloudTrpcProvider
				answers={
					parameters.cloudPending ? {} : (parameters.cloud as StoryCloudAnswers)
				}
			>
				<LocalHostServiceContext.Provider value={LOCAL_HOST}>
					<StoryRouter>
						<Story />
					</StoryRouter>
				</LocalHostServiceContext.Provider>
			</StoryCloudTrpcProvider>
		),
	],
} satisfies Meta<typeof EnvironmentsSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Typical: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("acme/web, acme/design-system");
		await expect(canvas.getByText("release/2026-12")).toBeVisible();
		await expect(canvas.getByText("2 of 10 environments")).toBeVisible();
	},
};

export const ArchiveButtonOnKeyboardFocus: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Web app");
		const archive = canvas.getAllByRole("button", {
			name: "Archive environment",
		})[0];
		if (!archive) throw new Error("Expected an archive button");
		archive.focus();
		await waitFor(() =>
			expect(
				getComputedStyle(archive.parentElement as HTMLElement).opacity,
			).toBe("1"),
		);
	},
};

export const Empty: Story = {
	parameters: {
		cloud: cloudAnswers({ environments: [], usage: { used: 0, limit: 10 } }),
	},
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("No environments yet.");
	},
};

export const Loading: Story = {
	parameters: { cloudPending: true },
	play: async ({ canvasElement }) => {
		await expect(canvasElement).not.toHaveTextContent("No environments yet.");
		await expect(
			within(canvasElement).getByRole("button", { name: "New environment" }),
		).toBeEnabled();
	},
};

export const LoadFailed: Story = {
	parameters: {
		cloud: {
			...cloudAnswers(),
			"environment.list": () => {
				throw new Error("Cloud workspaces are not enabled for Acme.");
			},
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Could not load environments.");
		await expect(
			canvas.getByText("Cloud workspaces are not enabled for Acme."),
		).toBeVisible();
	},
};

export const AtPlanLimit: Story = {
	parameters: { cloud: cloudAnswers({ usage: { used: 5, limit: 5 } }) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("5 of 5 environments");
		await expect(
			canvas.getByRole("button", { name: "New environment" }),
		).toBeDisabled();
		await expect(
			canvas.getByRole("link", { name: "Upgrade to Team" }),
		).toHaveAttribute("href", "/settings/billing/plans");
	},
};

export const OverPlanLimit: Story = {
	parameters: {
		cloud: cloudAnswers({
			environments: LONG_ENVIRONMENTS.slice(1, 11),
			usage: { used: 10, limit: 5 },
		}),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("10 of 5 environments");
		await expect(
			canvas.getByText(/The 10 you have keep working/),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "New environment" }),
		).toBeDisabled();
	},
};

export const AtPlanLimitNotTheOwner: Story = {
	parameters: { cloud: cloudAnswers({ usage: { used: 5, limit: 5 } }) },
	decorators: [withUpgradeAction({ kind: "ask-owner" })],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(/Only an owner can change the plan/);
		await expect(
			canvas.queryByRole("link", { name: /Upgrade/ }),
		).not.toBeInTheDocument();
	},
};

export const PlanWithoutEnvironments: Story = {
	parameters: {
		cloud: cloudAnswers({ environments: [], usage: { used: 0, limit: 0 } }),
	},
	decorators: [
		withUpgradeAction({ kind: "upgrade", planName: "Pro", inApp: true }),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Your plan does not include cloud environments.");
		await expect(canvas.queryByText("0 of 0 environments")).toBeNull();
		await expect(
			canvas.getByRole("button", { name: "New environment" }),
		).toBeDisabled();
	},
};

export const LongNamesAndManyRows: Story = {
	parameters: { cloud: cloudAnswers({ environments: LONG_ENVIRONMENTS }) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const personal = await canvas.findByText("Personal");
		const row = personal.closest("button");
		if (!row) throw new Error("Expected the environment row");
		await expect(personal.getBoundingClientRect().right).toBeLessThanOrEqual(
			row.getBoundingClientRect().right,
		);
		await expect(
			canvas.getAllByRole("button", { name: /Platform service/ }),
		).toHaveLength(11);
		expectSoundLayout(canvasElement.firstElementChild ?? canvasElement);
	},
};

export const NarrowWithPlanNotice: Story = {
	parameters: {
		cloud: cloudAnswers({ environments: [], usage: { used: 0, limit: 0 } }),
	},
	decorators: [
		(Story) => (
			<div className="w-[520px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("link", { name: "Upgrade to Team" });
		const heading = canvas.getByRole("heading", { name: "Environments" });
		await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
		expectSoundLayout(canvasElement.firstElementChild ?? canvasElement);
	},
};
