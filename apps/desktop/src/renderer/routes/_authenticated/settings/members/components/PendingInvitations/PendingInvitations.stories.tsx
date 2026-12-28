import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { withOrganizationRole } from "renderer/lib/storybook/StoryOrganizationRole";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { withUpgradeAction } from "renderer/lib/storybook/StoryUpgradeAction";
import { expect, within } from "storybook/test";
import { SETTING_ITEM_ID } from "../../../utils/settings-search";
import { PendingInvitations } from "./PendingInvitations";

const INVITER = {
	id: "user-maya",
	name: "Maya Lindqvist",
	email: "maya@paradev.dev",
	image: null,
};

function invitation(index: number, email: string, role = "member") {
	return {
		id: `invitation-${index}`,
		email,
		role,
		status: "pending",
		expiresAt: new Date("2026-12-20T10:00:00.000Z"),
		createdAt: new Date(`2026-12-0${(index % 9) + 1}T10:00:00.000Z`),
		inviterId: INVITER.id,
		inviter: INVITER,
	};
}

const TYPICAL = [
	invitation(1, "jonas@paradev.dev"),
	invitation(2, "priya.raman@paradev.dev", "admin"),
];

const LONG_EMAIL =
	"alexandria.konstantinopoulou-vandenberghe@engineering.platform.paradev-enterprise.example.com";

function withInvitations(
	answer: () => unknown,
	others: StoryCloudAnswers = {},
) {
	return (Story: () => React.ReactNode) => (
		<StoryCloudTrpcProvider
			answers={{ ...others, "organization.listInvitations": answer }}
		>
			<Story />
		</StoryCloudTrpcProvider>
	);
}

const FULL_PLAN: StoryCloudAnswers = {
	"billing.activePlan": () => ({
		organizationId: "story-organization",
		plan: "pro",
		status: "active",
		seatLimit: 5,
		scheduledSeatLimit: null,
		billingProvider: "autumn",
	}),
	"organization.listMembers": () =>
		["maya", "jonas", "priya", "tomas"].map((name) => ({
			userId: `user-${name}`,
			role: "member",
		})),
};

const STILL_OPEN = {
	...invitation(1, "jonas@paradev.dev"),
	expiresAt: new Date("2099-01-01T10:00:00.000Z"),
};

const WITH_INVITE_BUTTON = {
	visibleItems: [
		SETTING_ITEM_ID.ORGANIZATION_MEMBERS_PENDING_INVITATIONS,
		SETTING_ITEM_ID.ORGANIZATION_MEMBERS_INVITE,
	],
};

async function expectNotCut(element: HTMLElement) {
	await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
}

const meta = {
	component: PendingInvitations,
	args: {
		visibleItems: [SETTING_ITEM_ID.ORGANIZATION_MEMBERS_PENDING_INVITATIONS],
	},
	decorators: [(Story) => <div className="max-w-4xl">{Story()}</div>],
} satisfies Meta<typeof PendingInvitations>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Typical: Story = {
	decorators: [withInvitations(() => TYPICAL)],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Dec 2, 2026")).toBeVisible();
	},
};

export const Empty: Story = {
	decorators: [withInvitations(() => [])],
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("No pending invitations"),
		).toBeVisible();
	},
};

export const Loading: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByText("No pending invitations"),
		).toBeNull();
	},
};

export const LoadFailed: Story = {
	decorators: [
		withInvitations(() => {
			throw new Error("Network request failed");
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Could not load invitations."),
		).toBeVisible();
		await expect(canvas.queryByText("No pending invitations")).toBeNull();
	},
};

export const LongEmailsNarrow: Story = {
	decorators: [
		withInvitations(() => [
			invitation(1, LONG_EMAIL, "admin"),
			...Array.from({ length: 11 }, (_, index) =>
				invitation(index + 2, `teammate-${index + 2}@paradev.dev`),
			),
		]),
		(Story) => <div className="w-[480px]">{Story()}</div>,
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const email = await canvas.findByText(LONG_EMAIL);
		const table = email.closest("table");
		if (!table?.parentElement) throw new Error("Expected the table");
		await expectNotCut(table.parentElement);
		await expect(canvas.getAllByRole("row")).toHaveLength(13);
	},
};

export const PlanIsFull: Story = {
	args: WITH_INVITE_BUTTON,
	decorators: [
		withInvitations(() => [STILL_OPEN], FULL_PLAN),
		withOrganizationRole("owner"),
		(Story) => <StoryRouter>{Story()}</StoryRouter>,
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Your plan allows 5 members.");
		await expect(
			canvas.getByRole("button", { name: "Invite member" }),
		).toBeDisabled();
		await expect(
			canvas.getByRole("link", { name: "Upgrade to Team" }),
		).toHaveAttribute("href", "/settings/billing/plans");
	},
};

export const PlanIsFullForAnAdmin: Story = {
	args: WITH_INVITE_BUTTON,
	decorators: [
		withInvitations(() => [STILL_OPEN], FULL_PLAN),
		withOrganizationRole("admin"),
		withUpgradeAction({ kind: "ask-owner" }),
		(Story) => <StoryRouter>{Story()}</StoryRouter>,
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(/Only an owner can change the plan/);
		await expect(canvas.queryByRole("link")).toBeNull();
	},
};
