import type { Meta, StoryObj } from "@storybook/react-native";
import { ExternalLink, SquareTerminal } from "lucide-react-native";
import { View } from "react-native";
import { MIGRATION_APPROVAL } from "../../../../fixtures";
import { ApprovalOutcome } from "./ApprovalOutcome";

const ANSWERED = { ...MIGRATION_APPROVAL, status: "answered" } as const;

const meta = {
	title: "workspace/ApprovalOutcome",
	component: ApprovalOutcome,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		approval: { ...ANSWERED, decision: { type: "accept" } },
		icon: SquareTerminal,
	},
} satisfies Meta<typeof ApprovalOutcome>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const TitleAbove: Story = { args: { titleAbove: true } };

export const AllowedForSession: Story = {
	args: {
		approval: { ...ANSWERED, decision: { type: "accept_for_session" } },
	},
};

/** The label of the option that was picked, cut at half the row. */
export const LongOption: Story = {
	args: {
		approval: {
			...ANSWERED,
			options: [
				{
					optionId: "always",
					label: "Always allow bun run --cwd packages/db in this project",
					kind: "allow_always",
				},
			],
			decision: { type: "option", optionId: "always" },
		},
	},
};

export const LinkOpened: Story = {
	args: {
		approval: {
			...ANSWERED,
			title: "Sign in to Linear",
			link: { url: "https://linear.app/oauth/authorize" },
			decision: { type: "accept" },
		},
		icon: ExternalLink,
	},
};

export const Expired: Story = {
	args: { approval: { ...MIGRATION_APPROVAL, status: "stale" } },
};
