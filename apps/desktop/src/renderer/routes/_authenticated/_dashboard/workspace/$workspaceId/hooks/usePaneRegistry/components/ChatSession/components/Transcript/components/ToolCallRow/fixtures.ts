import {
	emptySnapshot,
	reduceMany,
	type SessionSnapshot,
	storedEnvelopes,
} from "@superset/chat/core";
import type { Item, ToolCall, ToolContent } from "@superset/chat/protocol";

export const STORY_NOW_MS = Date.UTC(2026, 11, 4, 20, 0, 0);
export const STARTED_MS = STORY_NOW_MS - 42_000;

export const LONG_PATH =
	"/Users/dev/projects/acme-platform/packages/billing-service-internal-tools/src/components/InvoiceReconciliationSchedulerConfigurationPanel/InvoiceReconciliationSchedulerConfigurationPanelWithExtraLongName.tsx";

/** A long folder with a file name of normal length. */
export const LONG_DIR_PATH = `${LONG_PATH.slice(0, LONG_PATH.lastIndexOf("/"))}/index.ts`;

export const LONG_WORD =
	"ThisIsOneVeryLongIdentifierWithNoSpacesAtAllThatAToolMightPrintIntoItsTitleOrOutputWhenItFailsBadly_0123456789abcdef";

export const LONG_SENTENCE =
	"Run the full integration suite for the billing service against the staging database, then compare the results with the snapshot from last week and write a short report of every difference you find";

const SMALL_OLD = `export function total(items: Item[]) {
	let sum = 0;
	for (const item of items) sum += item.price;
	return sum;
}
`;

const SMALL_NEW = `export function total(items: Item[], tax = 0) {
	let sum = 0;
	for (const item of items) sum += item.price * item.quantity;
	return Math.round(sum * (1 + tax) * 100) / 100;
}
`;

export const diffContent = (
	path = "/repo/src/cart/total.ts",
	oldText: string | null = SMALL_OLD,
	newText = SMALL_NEW,
): Extract<ToolContent, { type: "diff" }> => ({
	type: "diff",
	path,
	oldText,
	newText,
});

export const longDiffContent = (
	path = "/repo/src/cart/prices.ts",
): Extract<ToolContent, { type: "diff" }> => {
	const oldLines = Array.from(
		{ length: 120 },
		(_, index) => `export const PRICE_${index} = ${index * 10};`,
	);
	const newLines = oldLines.map((line, index) =>
		index % 4 === 0 ? `export const PRICE_${index} = ${index * 10 + 5};` : line,
	);
	return {
		type: "diff",
		path,
		oldText: `${oldLines.join("\n")}\n`,
		newText: `${newLines.join("\n")}\n`,
	};
};

const LONG_OUTPUT = Array.from(
	{ length: 80 },
	(_, index) =>
		`✓ packages/billing/src/invoice.test.ts > invoice ${index + 1} totals match the ledger (${(index % 7) + 2} ms)`,
).join("\n");

export const terminalContent = (
	overrides: Partial<Extract<ToolContent, { type: "terminal" }>> = {},
): Extract<ToolContent, { type: "terminal" }> => ({
	type: "terminal",
	command: "bun test packages/billing",
	output: " 12 pass\n 0 fail\nRan 12 tests across 3 files. [1.42s]",
	exitCode: 0,
	...overrides,
});

export const longTerminalContent = terminalContent({ output: LONG_OUTPUT });

export function toolCall(overrides: Partial<ToolCall> = {}): ToolCall {
	return {
		id: "tool-1",
		kind: "tool_call",
		startedAtMs: STARTED_MS,
		title: "Edit",
		toolKind: "edit",
		toolName: "edit",
		status: "completed",
		content: [diffContent()],
		...overrides,
	};
}

export const TOOLS = {
	edited: toolCall(),
	editing: toolCall({ id: "tool-editing", status: "running" }),
	created: toolCall({
		id: "tool-created",
		title: "Write",
		content: [diffContent("/repo/src/cart/discount.ts", null)],
	}),
	deleted: toolCall({
		id: "tool-deleted",
		title: "Delete",
		toolKind: "delete",
		content: [
			{
				...diffContent("/repo/src/cart/legacy.ts", SMALL_OLD, ""),
				deleted: true,
			},
		],
	}),
	editFailed: toolCall({ id: "tool-edit-failed", status: "failed" }),
	editDeclined: toolCall({ id: "tool-edit-declined", status: "declined" }),
	editCanceled: toolCall({ id: "tool-edit-canceled", status: "canceled" }),
	editLongPath: toolCall({
		id: "tool-edit-long",
		content: [diffContent(LONG_PATH)],
	}),
	editLongDirectory: toolCall({
		id: "tool-edit-long-directory",
		content: [diffContent(LONG_DIR_PATH)],
	}),
	command: toolCall({
		id: "tool-command",
		title: "bun test packages/billing",
		toolKind: "execute",
		toolName: "bash",
		rawInput: { command: "bun test packages/billing" },
		content: [terminalContent()],
	}),
	commandFailed: toolCall({
		id: "tool-command-failed",
		title: "bun run typecheck",
		toolKind: "execute",
		toolName: "bash",
		status: "failed",
		rawInput: { command: "bun run typecheck" },
		content: [
			terminalContent({
				command: "bun run typecheck",
				output:
					"src/cart/total.ts(3,40): error TS2339: Property 'quantity' does not exist on type 'Item'.",
				exitCode: 2,
			}),
		],
	}),
	commandRunning: toolCall({
		id: "tool-command-running",
		title: "Terminal",
		toolKind: "execute",
		toolName: "bash",
		status: "running",
		rawInput: { command: "bun test packages/billing" },
		content: [terminalContent({ exitCode: undefined, output: " 4 pass" })],
	}),
	commandLong: toolCall({
		id: "tool-command-long",
		title: `bun run scripts/report.ts --project ${LONG_WORD}`,
		toolKind: "execute",
		toolName: "bash",
		rawInput: { command: `bun run scripts/report.ts --project ${LONG_WORD}` },
		content: [
			{
				...longTerminalContent,
				command: `bun run scripts/report.ts --project ${LONG_WORD}`,
				truncated: true,
			},
		],
	}),
	read: toolCall({
		id: "tool-read",
		title: "sed -n '120,160p' src/cart/total.ts",
		toolKind: "execute",
		toolName: "bash",
		rawInput: { command: "sed -n '120,160p' src/cart/total.ts" },
		content: [],
	}),
	search: toolCall({
		id: "tool-search",
		title: "rg -n --type ts useQueue src",
		toolKind: "execute",
		toolName: "bash",
		rawInput: { command: "rg -n --type ts useQueue src" },
		content: [],
	}),
	list: toolCall({
		id: "tool-list",
		title: "ls -la src/components",
		toolKind: "execute",
		toolName: "bash",
		status: "running",
		rawInput: { command: "ls -la src/components" },
		content: [],
	}),
	readLongPath: toolCall({
		id: "tool-read-long",
		title: `cat ${LONG_PATH.slice(1)}`,
		toolKind: "execute",
		toolName: "bash",
		rawInput: { command: `cat ${LONG_PATH.slice(1)}` },
		content: [],
	}),
	fetch: toolCall({
		id: "tool-fetch",
		title: "Fetch https://example.com/docs/billing/webhooks",
		toolKind: "fetch",
		toolName: "fetch",
		content: [
			{
				type: "text",
				text: "## Webhooks\n\nThe billing service sends an `invoice.paid` event after each payment. Retries use **exponential backoff** for up to 3 days.",
			},
		],
	}),
	longTitle: toolCall({
		id: "tool-long-title",
		title: LONG_SENTENCE,
		toolKind: "other",
		toolName: "task",
		content: [{ type: "text", text: LONG_SENTENCE }],
	}),
	unbrokenTitle: toolCall({
		id: "tool-unbroken-title",
		title: LONG_WORD,
		toolKind: "other",
		toolName: "custom",
		content: [{ type: "text", text: LONG_WORD }],
	}),
	noBody: toolCall({
		id: "tool-no-body",
		title: "Read README.md",
		toolKind: "read",
		toolName: "read",
		content: [],
	}),
	plugin: toolCall({
		id: "tool-plugin",
		title: "mcp__linear__create_issue",
		toolKind: "other",
		toolName: "mcp__linear__create_issue",
		mcpServer: { name: "linear", tool: "create_issue" },
		content: [{ type: "text", text: "Created issue ENG-1042." }],
	}),
	codexAppFailed: toolCall({
		id: "tool-codex-app-failed",
		title: "codex_apps: stripe.list_available_accounts_or_orgs",
		toolKind: "other",
		toolName: "codex_apps/stripe.list_available_accounts_or_orgs",
		mcpServer: {
			name: "codex_apps",
			tool: "stripe.list_available_accounts_or_orgs",
		},
		status: "failed",
		content: [{ type: "text", text: "Could not load Stripe accounts." }],
	}),
	pluginPdevHyphenated: toolCall({
		id: "tool-plugin-pdev-hyphenated",
		title: "mcp__google_calendar__list_events",
		toolKind: "other",
		toolName: "mcp__google_calendar__list_events",
		mcpServer: { name: "google_calendar", tool: "list_events" },
		content: [{ type: "text", text: "3 events today." }],
	}),
	paradevTask: toolCall({
		id: "tool-paradev-task",
		title: "mcp__paradev__tasks_create",
		toolKind: "other",
		toolName: "mcp__paradev__tasks_create",
		mcpServer: { name: "paradev", tool: "tasks_create" },
		content: [
			{
				type: "text",
				text: JSON.stringify({
					task: {
						title:
							"Move invoice reconciliation to the nightly job and add a retry for failed payments",
					},
				}),
			},
		],
	}),
} satisfies Record<string, ToolCall>;

export function appAuthFailure(
	reason: "disabled_by_admin" | "reauthentication_required",
): ToolCall {
	return {
		...TOOLS.codexAppFailed,
		rawOutput: {
			_meta: {
				_codex_apps: {
					connector_auth_failure: {
						is_auth_failure: true,
						auth_reason: reason,
						connector_id: "asdk_app_00000000000000000000000000000000",
						install_url:
							"https://chatgpt.com/plugins/plugin_asdk_app_00000000000000000000000000000000",
					},
				},
			},
		},
	};
}
export const reconnectApp = appAuthFailure("reauthentication_required");
export const adminDisabled = appAuthFailure("disabled_by_admin");

export const unlinkedAccount = toolCall({
	id: "unlinked",
	title: "superhuman: get_thread",
	toolName: "superhuman/get_thread",
	toolKind: "other",
	mcpServer: { name: "superhuman", tool: "get_thread" },
	status: "failed",
	content: [{ type: "text", text: '{"error":"account_not_linked"}' }],
});

export function replayPluginCall(
	server: string,
	tool: string,
	title: string,
	result: unknown,
) {
	const item = toolCall({
		title,
		toolKind: "execute",
		toolName: "execute",
		status: "failed",
		id: title,
		rawInput: { server, tool, arguments: {} },
		rawOutput: { result, error: null },
		content: [],
	});
	const snapshot = reduceMany(
		emptySnapshot(),
		storedEnvelopes("chat", "epoch", [
			{
				seq: 1,
				event: {
					type: "session",
					session: { harness: "codex-acp", status: "idle" },
				},
			},
			{ seq: 2, event: { type: "item", turnId: "turn", item } },
		]),
	);
	return snapshot.items.get(item.id)?.item as ToolCall;
}

export const subagentCall = (overrides: Partial<ToolCall> = {}): ToolCall =>
	toolCall({
		id: "subagent-1",
		title: "Billing reviewer",
		toolKind: "think",
		toolName: "subagent",
		subagent: true,
		subagentStatus: "running",
		status: "running",
		content: [],
		...overrides,
	});

export function storySnapshot(items: readonly Item[]): SessionSnapshot {
	return {
		session: { status: "running", harness: "claude", backgroundTasks: [] },
		turns: new Map(),
		items: new Map(items.map((item) => [item.id, { item, turnId: "turn-1" }])),
		liveStreams: new Map(),
		cursor: null,
		pendingReset: null,
	};
}

/** Pins `Date.now` so running clocks show the same value on every run. */
export function freezeNow(now = STORY_NOW_MS): () => void {
	const realNow = Date.now;
	Date.now = () => now;
	return () => {
		Date.now = realNow;
	};
}

export const taskCall = toolCall({
	id: "task-1",
	title: "Review the billing changes",
	toolKind: "other",
	toolName: "task",
	status: "running",
	content: [],
});

const child = <T extends Item>(item: T): T => ({
	...item,
	parentItemId: "task-1",
});

/** One item of each kind a task's child list can hold. */
export const TASK_CHILDREN: Item[] = [
	child({
		id: "child-prompt",
		kind: "user_message",
		from: "parent",
		startedAtMs: STARTED_MS + 1,
		content: [
			{
				type: "text",
				text: "Check the cart total change for rounding errors.",
			},
		],
	}),
	child({
		id: "child-thinking",
		kind: "reasoning",
		startedAtMs: STARTED_MS + 2,
		text: "The total now multiplies by quantity, so the old tests will fail.",
	}),
	child({ ...TOOLS.read, id: "child-read", startedAtMs: STARTED_MS + 3 }),
	child({ ...TOOLS.command, id: "child-command", startedAtMs: STARTED_MS + 4 }),
	child({
		id: "child-plan",
		kind: "plan",
		startedAtMs: STARTED_MS + 5,
		entries: [
			{ text: "Read the cart module", status: "completed" },
			{ text: "Run the billing tests", status: "in_progress" },
			{ text: "Write the review", status: "pending" },
		],
	}),
	child({
		id: "child-notice",
		kind: "notice",
		noticeKind: "info",
		startedAtMs: STARTED_MS + 6,
		text: "The subagent switched to a smaller model.",
	}),
	child({
		id: "child-reply",
		kind: "agent_message",
		startedAtMs: STARTED_MS + 7,
		text: "Rounding is correct. One test still expects the old total.",
	}),
];

export const subagentChildren = (count: number): ToolCall[] =>
	Array.from({ length: count }, (_, index) =>
		subagentCall({
			id: `subagent-${index + 1}`,
			parentItemId: "task-1",
			title: `Reviewer ${index + 1}`,
			subagentStatus: (["running", "idle", "failed", "stopped"] as const)[
				index % 4
			],
			status: index % 4 === 0 ? "running" : "completed",
		}),
	);
