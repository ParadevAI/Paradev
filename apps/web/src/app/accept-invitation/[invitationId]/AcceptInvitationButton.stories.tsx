import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, within } from "storybook/test";
import { AcceptInvitationButton } from "./AcceptInvitationButton";

function stubFetch(response: () => Promise<Response>) {
	return () => {
		spyOn(window, "fetch").mockImplementation(response);
	};
}

const meta = {
	title: "Invitations/Accept invitation button",
	component: AcceptInvitationButton,
	args: {
		invitationId: "inv_5c21e0",
		token: "tok_northwind_invite",
	},
	decorators: [
		(Story) => (
			<div className="flex flex-col items-center gap-6 p-6 text-center">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AcceptInvitationButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Accept invitation" }),
		).toBeEnabled();
	},
};

export const Processing: Story = {
	beforeEach: stubFetch(() => new Promise(() => {})),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Accept invitation" }),
		);
		await expect(
			await canvas.findByRole("button", { name: "Processing..." }),
		).toBeDisabled();
	},
};

export const InvalidLink: Story = {
	beforeEach: stubFetch(async () => new Response(null, { status: 404 })),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Accept invitation" }),
		);
		await expect(
			await canvas.findByText(
				"This invitation link is invalid or has expired.",
			),
		).toBeVisible();
	},
};
