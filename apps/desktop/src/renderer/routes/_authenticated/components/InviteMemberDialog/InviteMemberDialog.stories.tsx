import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { withOrganizationRole } from "renderer/lib/storybook/StoryOrganizationRole";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { useInviteMemberDialogStore } from "renderer/stores/invite-member-dialog";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { InviteMemberDialog } from "./InviteMemberDialog";

const MEMBERS = ["maya", "jonas", "priya", "tomas", "ines"].map((name) => ({
	userId: `user-${name}`,
	role: "member",
}));

const meta = {
	component: InviteMemberDialog,
	parameters: { seatLimit: null },
	decorators: [
		withOrganizationRole("owner"),
		(Story, { parameters }) => (
			<StoryCloudTrpcProvider
				answers={{
					"organization.list": () => [
						{ id: "story-organization", name: "Acme Labs" },
					],
					"organization.listMembers": () => MEMBERS,
					"organization.listInvitations": () => [],
					"billing.activePlan": () => ({
						organizationId: "story-organization",
						plan: "pro",
						status: "active",
						seatLimit: parameters.seatLimit,
						scheduledSeatLimit: null,
						billingProvider: "autumn",
					}),
				}}
			>
				<StoryRouter>
					<Story />
				</StoryRouter>
			</StoryCloudTrpcProvider>
		),
	],
	beforeEach: () => {
		useInviteMemberDialogStore.setState({ isOpen: true });
		return () => useInviteMemberDialogStore.setState({ isOpen: false });
	},
} satisfies Meta<typeof InviteMemberDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const dialog = () => within(document.body);

export const RoomForMore: Story = {
	play: async () => {
		await userEvent.type(
			await dialog().findByLabelText("Email"),
			"sam@acme.dev",
		);
		await waitFor(() =>
			expect(
				dialog().getByRole("button", { name: "Send Invitation" }),
			).toBeEnabled(),
		);
	},
};

export const PlanIsFull: Story = {
	parameters: { seatLimit: 5 },
	play: async () => {
		await dialog().findByText("Your plan allows 5 members.");
		await userEvent.type(dialog().getByLabelText("Email"), "sam@acme.dev");
		await expect(
			dialog().getByRole("button", { name: "Send Invitation" }),
		).toBeDisabled();
		await expect(
			dialog().getByRole("link", { name: "Upgrade to Team" }),
		).toHaveAttribute("href", "/settings/billing/plans");
	},
};
