import type { Meta, StoryObj } from "@storybook/react-vite";
import { getConnector } from "@superset/shared/connectors";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, userEvent, within } from "storybook/test";
import { ConnectorSection } from "./ConnectorSection";

const accounts = [
	{ id: "personal", externalUserLabel: "Personal", needsReauth: false },
	{ id: "work", externalUserLabel: "Work", needsReauth: true },
];

const meta = {
	component: ConnectorSection,
	args: { slug: "stripe", organizationId: "story-org" },
	decorators: [
		(Story, { args, parameters }) => (
			<StoryCloudTrpcProvider
				answers={{
					"connectors.get": () => getConnector(args.slug),
					"connectors.status": () =>
						(parameters.accounts ?? accounts).map(
							(account: (typeof accounts)[number]) => ({
								...account,
								connector: args.slug,
							}),
						),
				}}
			>
				<div data-testid="pane" style={{ width: parameters.paneWidth ?? 500 }}>
					<Story />
				</div>
			</StoryCloudTrpcProvider>
		),
	],
} satisfies Meta<typeof ConnectorSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstConnection: Story = {
	parameters: { accounts: [] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", { name: "Continue to Stripe" }),
		).toBeEnabled();
		await expect(
			canvas.queryByRole("button", { name: "Reconnect" }),
		).toBeNull();
	},
};

export const OneExpiredAccount: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const work = within(await canvas.findByRole("group", { name: "Work" }));
		const personal = within(canvas.getByRole("group", { name: "Personal" }));
		await expect(work.getByRole("button", { name: "Reconnect" })).toBeEnabled();
		await expect(personal.getByText("Connected")).toBeVisible();
		await expect(
			personal.queryByRole("button", { name: "Reconnect" }),
		).toBeNull();
		await expect(
			canvas.getByRole("button", { name: "Connect another account" }),
		).toBeEnabled();
	},
};

export const AddingAnotherAccount: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Connect another account" }),
		);
		await expect(
			canvas.getByRole("button", { name: "Continue to Stripe" }),
		).toBeEnabled();
		await expect(
			canvas.getByRole("button", { name: "Reconnect" }),
		).toBeEnabled();
		await expect(canvas.getByText("Personal")).toBeVisible();
	},
};

export const OrganizationConnection: Story = {
	args: { slug: "sentry" },
	parameters: {
		accounts: [
			{ id: "team", externalUserLabel: "Engineering", needsReauth: false },
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Engineering")).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Connect another account" }),
		).toBeNull();
	},
};

export const ExpiredNarrow: Story = {
	parameters: { paneWidth: 320 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("button", { name: "Reconnect" });
		const account = canvas.getByText("Work");
		await expect(account.clientWidth).toBeGreaterThan(0);
		await expect(account.scrollWidth).toBeLessThanOrEqual(account.clientWidth);
		expectSoundLayout(canvas.getByTestId("pane"));
	},
};
