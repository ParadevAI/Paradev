import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { MIGRATION_APPROVAL, toolCall } from "../../fixtures";
import { ApprovalCard } from "./ApprovalCard";

const MIGRATE_COMMAND = "bun run --cwd packages/db db:migrate";

const CLEAN_COMMAND = [
	"git fetch origin main",
	"git rebase origin/main",
	"bun install --frozen-lockfile",
	"bun run typecheck --filter=@superset/mobile",
	"bun run lint --filter=@superset/mobile",
	"bun test apps/mobile/screens",
	"rm -rf $WORK/$dir/node_modules",
	"git push --force-with-lease origin HEAD",
].join(" && ");

const BUILD_SCRIPT = Array.from(
	{ length: 16 },
	(_, index) => `bun run --cwd packages/service-${index + 1} build`,
).join("\n");

const LINEAR_SIGN_IN =
	"https://linear.app/oauth/authorize?client_id=paradev&scope=read,write&redirect_uri=https%3A%2F%2Fapp.paradev.com%2Fcallback";

const shellCall = (command: string) =>
	toolCall("tool-migrate", {
		title: command,
		toolKind: "execute",
		status: "running",
		completedAtMs: undefined,
		rawInput: { command },
	});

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

/** No options from the agent: Deny, Allow for session and Run once. */
export const Default: Story = {
	args: { target: shellCall(MIGRATE_COMMAND) },
};

export const WithReason: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: MIGRATE_COMMAND,
			reason: "The command writes to a database outside the workspace.",
		},
		target: shellCall(MIGRATE_COMMAND),
	},
};

/** The preview is the deletion; Full command marks it in the whole command. */
export const DangerousDeletion: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: CLEAN_COMMAND,
			detail: undefined,
			reason:
				"Dangerous rm operation on possibly-empty variable path: $WORK/$dir/node_modules in `rm -rf $WORK/$dir/node_modules` (rewrite it as a literal path)",
			options: [
				{ optionId: "yes", label: "Yes", kind: "allow_once" },
				{ optionId: "no", label: "No", kind: "reject_once" },
			],
		},
		modeId: "bypassPermissions",
		target: shellCall(CLEAN_COMMAND),
	},
};

/** Not a command, so the mode note also says why the agent asks. */
export const FullAccessMode: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: "Edit /etc/hosts",
			detail: undefined,
		},
		modeId: "full-access",
	},
};

export const WithOptions: Story = {
	args: {
		target: shellCall(MIGRATE_COMMAND),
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
	args: {
		asker: "Review the migration",
		target: shellCall(MIGRATE_COMMAND),
	},
};

/** Shows the address; allowing opens it first. */
export const OpenLink: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: "Sign in to Linear",
			detail: [{ type: "text", text: LINEAR_SIGN_IN }],
			link: { url: LINEAR_SIGN_IN },
		},
	},
};

/** Only a web address can be opened. */
export const UnopenableLink: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: "Open the local report",
			detail: undefined,
			link: { url: "file:///workspace/report.html" },
		},
	},
};

/** The diff is closed; opened, it scrolls. */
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

/** The request names only the file; the diff comes from the call it approves. */
export const EditFromCall: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: "Edit apps/api/src/timeouts.ts",
			detail: undefined,
		},
		target: toolCall("tool-edit", {
			title: "Edit apps/api/src/timeouts.ts",
			toolKind: "edit",
			status: "running",
			completedAtMs: undefined,
			content: [
				{
					type: "diff",
					path: "apps/api/src/timeouts.ts",
					oldText: "export const TIMEOUT_MS = 5_000;\n",
					newText: "export const TIMEOUT_MS = 30_000;\n",
				},
			],
		}),
	},
};

/** A read-only view draws the request without buttons. */
export const ReadOnly: Story = {
	args: { onRespond: undefined, target: shellCall(MIGRATE_COMMAND) },
};

export const Allowed: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			status: "answered",
			decision: { type: "accept" },
		},
		target: shellCall(MIGRATE_COMMAND),
	},
};

export const AllowedAfterTarget: Story = {
	args: { ...Allowed.args, afterTarget: true },
};

export const Denied: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			status: "answered",
			decision: { type: "decline" },
		},
		target: shellCall(MIGRATE_COMMAND),
	},
};

/** The agent stopped waiting before anyone answered. */
export const Expired: Story = {
	args: {
		approval: { ...MIGRATION_APPROVAL, status: "stale" },
		target: shellCall(MIGRATE_COMMAND),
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

/** Some agents put the whole script in the title too; it scrolls in place. */
export const ScriptInTitle: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: `Allow Bash: ${BUILD_SCRIPT}?`,
			detail: undefined,
		},
		target: shellCall(BUILD_SCRIPT),
	},
};

/** A reopened chat whose shell call has not loaded its command. */
export const CommandNotLoaded: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: MIGRATE_COMMAND,
			detail: undefined,
		},
		target: {
			...shellCall(MIGRATE_COMMAND),
			rawInput: undefined,
			bodyOmitted: true,
		},
	},
};

/** The title and the choices wrap onto more lines. */
export const LongTitleAndOptions: Story = {
	args: {
		target: shellCall(MIGRATE_COMMAND),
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
