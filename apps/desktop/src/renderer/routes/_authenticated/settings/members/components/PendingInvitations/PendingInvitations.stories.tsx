import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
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

function withInvitations(answer: () => unknown) {
	return (Story: () => React.ReactNode) => (
		<StoryCloudTrpcProvider
			answers={{ "organization.listInvitations": answer }}
		>
			<Story />
		</StoryCloudTrpcProvider>
	);
}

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
