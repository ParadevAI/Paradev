import type { Meta, StoryObj } from "@storybook/react-vite";
import { CheckIcon, XIcon } from "lucide-react";
import { expect, fn, within } from "storybook/test";
import {
	Confirmation,
	ConfirmationAccepted,
	ConfirmationAction,
	ConfirmationActions,
	ConfirmationRejected,
	ConfirmationRequest,
	ConfirmationTitle,
} from "./confirmation";

const meta = {
	title: "AI Elements/Confirmation",
	component: Confirmation,
	args: {
		approval: { id: "approval-01" },
		state: "approval-requested",
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
	render: (args) => (
		<Confirmation {...args}>
			<ConfirmationTitle>
				<ConfirmationRequest>
					The agent wants to run{" "}
					<code className="font-mono text-xs">
						git push --force-with-lease origin fix/tab-drag
					</code>
					.
				</ConfirmationRequest>
				<ConfirmationAccepted>
					<CheckIcon className="mr-1 inline size-4 text-green-600" />
					You allowed the force push to fix/tab-drag.
				</ConfirmationAccepted>
				<ConfirmationRejected>
					<XIcon className="mr-1 inline size-4 text-destructive" />
					You denied the force push to fix/tab-drag.
				</ConfirmationRejected>
			</ConfirmationTitle>
			<ConfirmationActions>
				<ConfirmationAction onClick={fn()} variant="outline">
					Deny
				</ConfirmationAction>
				<ConfirmationAction onClick={fn()}>Allow</ConfirmationAction>
			</ConfirmationActions>
		</Confirmation>
	),
} satisfies Meta<typeof Confirmation>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Requested: Story = {};

export const Accepted: Story = {
	args: {
		approval: { id: "approval-01", approved: true },
		state: "approval-responded",
	},
};

export const Rejected: Story = {
	args: {
		approval: {
			id: "approval-01",
			approved: false,
			reason: "Do not force push a shared branch.",
		},
		state: "output-denied",
	},
};

export const AcceptedAfterOutput: Story = {
	args: {
		approval: { id: "approval-01", approved: true },
		state: "output-available",
	},
};

export const LongRequest: Story = {
	render: (args) => (
		<Confirmation {...args}>
			<ConfirmationTitle>
				<ConfirmationRequest>
					The agent wants to delete 14 files under
					apps/desktop/src/renderer/screens/main/components/WorkspaceSidebar/components/LegacyWorkspaceList
					and remove their imports from 6 other files. This cannot be undone
					from the chat; you can restore the files with git.
				</ConfirmationRequest>
			</ConfirmationTitle>
			<ConfirmationActions>
				<ConfirmationAction onClick={fn()} variant="outline">
					Deny
				</ConfirmationAction>
				<ConfirmationAction onClick={fn()} variant="outline">
					Allow once
				</ConfirmationAction>
				<ConfirmationAction onClick={fn()}>
					Always allow in this workspace
				</ConfirmationAction>
			</ConfirmationActions>
		</Confirmation>
	),
	play: async ({ canvasElement }) => {
		const card = within(canvasElement).getByRole("alert");
		await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
	},
};
