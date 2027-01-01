import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { MIGRATION_APPROVAL } from "../../../../fixtures";
import { ApprovalActions } from "./ApprovalActions";

const meta = {
	title: "workspace/ApprovalActions",
	component: ApprovalActions,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		approval: MIGRATION_APPROVAL,
		command: false,
		onDecide: action("decide"),
		sending: false,
	},
} satisfies Meta<typeof ApprovalActions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Sending: Story = { args: { sending: true } };

/** Codex sends no kinds, and none of its options is the narrow grant. */
export const OptionsWithoutKind: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			options: [
				{ optionId: "accept", label: "Approve" },
				{
					optionId: "acceptForSession",
					label: "Approve for the rest of this session",
				},
				{ optionId: "decline", label: "Decline" },
			],
		},
	},
};

export const Link: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			link: { url: "https://linear.app/oauth/authorize" },
		},
	},
};

export const UnopenableLink: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			link: { url: "file:///workspace/report.html" },
		},
	},
};
