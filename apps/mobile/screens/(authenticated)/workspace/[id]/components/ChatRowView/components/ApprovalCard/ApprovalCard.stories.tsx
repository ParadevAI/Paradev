import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { MIGRATION_APPROVAL } from "../../fixtures";
import { ApprovalCard } from "./ApprovalCard";

const LONG_DIFF = Array.from(
	{ length: 30 },
	(_, index) =>
		`export const STEP_${index + 1}_TIMEOUT_MS = ${(index + 1) * 1_000};`,
).join("\n");

const meta = {
	title: "workspace/ApprovalCard",
	component: ApprovalCard,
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
		onRespond: async (approvalId, decision) =>
			action("respond")(approvalId, decision),
	},
} satisfies Meta<typeof ApprovalCard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No options from the agent: Deny and Allow. */
export const Default: Story = {};

export const WithOptions: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			options: [
				{ optionId: "allow", label: "Allow once", kind: "allow_once" },
				{
					optionId: "always",
					label: "Always allow db:migrate",
					kind: "allow_always",
				},
				{ optionId: "reject", label: "Reject", kind: "reject_once" },
			],
		},
	},
};

/** Asked from a subagent. */
export const FromSubagent: Story = {
	args: { asker: "Review the migration" },
};

/** Allowing opens the link first. */
export const OpenLink: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: "Sign in to Linear",
			detail: undefined,
			link: { url: "https://linear.app/oauth/authorize" },
		},
	},
};

/** Detail past 600 characters folds behind Show more. */
export const LongDetail: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: "Edit apps/api/src/timeouts.ts",
			detail: [
				{
					type: "diff",
					path: "apps/api/src/timeouts.ts",
					oldText: null,
					newText: LONG_DIFF,
				},
			],
		},
	},
};

/** A read-only view draws the request without buttons. */
export const ReadOnly: Story = { args: { onRespond: undefined } };

/** Answered or stale: one muted line. */
export const Answered: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			status: "answered",
			decision: { type: "accept" },
		},
	},
};

export const Deletion: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: "Delete legacy.ts",
			detail: [
				{
					type: "diff",
					path: "legacy.ts",
					oldText: "export const legacy = true;\n",
					newText: "",
					deleted: true,
				},
			],
		},
	},
};

/** The title and the choices wrap onto more lines. */
export const LongTitleAndOptions: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title:
				"Run bun run --cwd packages/db db:migrate against the preview branch and restart the API",
			options: [
				{ optionId: "allow", label: "Allow once", kind: "allow_once" },
				{
					optionId: "session",
					label: "Allow for this session",
					kind: "allow_always",
				},
				{
					optionId: "always",
					label: "Always allow bun run --cwd packages/db in this project",
					kind: "allow_always",
				},
				{
					optionId: "reject",
					label: "Reject and tell the agent what to do",
					kind: "reject_once",
				},
			],
		},
	},
};
