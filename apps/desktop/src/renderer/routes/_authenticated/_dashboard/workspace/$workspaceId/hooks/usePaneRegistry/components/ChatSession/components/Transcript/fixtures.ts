import {
	emptySnapshot,
	formatAttachmentTag,
	type OutboxEntry,
	reduceMany,
	type SessionSnapshot,
	withQuotedReplies,
} from "@superset/chat/core";
import type {
	AgentMessage,
	ApprovalRequest,
	Delta,
	DurableEvent,
	Envelope,
	Item,
	Notice,
	Plan,
	Reasoning,
	SessionState,
	ToolCall,
	Turn,
	UserContent,
	UserMessage,
} from "@superset/chat/protocol";
import { WORKSPACE_ATTACHMENTS_DIR } from "@superset/shared/workspace-attachments";
import { LONG_PATH } from "./components/ToolCallRow/fixtures";

export const STORY_SESSION_ID = "story-session";
export const STORY_WORKSPACE_ID = "story-workspace";
const EPOCH = "story-epoch";
const START_MS = Date.UTC(2026, 11, 7, 9, 0, 0);
const MINUTE = 60_000;

export const STORY_SESSION: SessionState = {
	status: "idle",
	harness: "claude",
	title: "Settings page dark mode",
	modeId: "default",
	modelId: "sonnet",
	availableModes: [
		{ id: "default", label: "Default" },
		{ id: "plan", label: "Plan" },
	],
	availableCommands: [
		{ name: "review", description: "Review the current diff" },
		{ name: "compact", description: "Summarize the chat to free context" },
	],
};

/** Writes items and turns in order, with fixed ids and times. */
export class ChatScript {
	private events: DurableEvent[] = [];
	private deltas: Delta[] = [];
	private clock = START_MS;
	private count = 0;
	private turnId = "";

	constructor(session: SessionState = STORY_SESSION) {
		this.events.push({ type: "session", session });
	}

	private nextId(prefix: string): string {
		this.count += 1;
		return `${prefix}-${this.count}`;
	}

	private tick(minutes = 1): number {
		this.clock += minutes * MINUTE;
		return this.clock;
	}

	private push<T extends Item>(item: T): T {
		this.events.push({ type: "item", item, turnId: this.turnId });
		return item;
	}

	turn(status: Turn["status"] = "completed", error?: Turn["error"]): this {
		this.turnId = this.nextId("turn");
		const startedAtMs = this.tick();
		this.events.push({
			type: "turn",
			turn: {
				id: this.turnId,
				status,
				startedAtMs,
				...(status === "running" ? {} : { completedAtMs: startedAtMs + 1 }),
				...(error ? { error } : {}),
				usage: {
					inputTokens: 18_400,
					cachedInputTokens: 12_000,
					outputTokens: 1_250,
				},
				sessionUsage: { contextUsed: 64_000, contextSize: 200_000 },
			},
		});
		return this;
	}

	/** Ends the open turn: a turn event replaces the one with the same id. */
	endTurn(status: Turn["status"], error?: Turn["error"]): this {
		const startedAtMs = START_MS;
		this.events.push({
			type: "turn",
			turn: {
				id: this.turnId,
				status,
				startedAtMs,
				completedAtMs: this.tick(),
				...(error ? { error } : {}),
			},
		});
		return this;
	}

	user(
		text: string | UserContent[],
		extra: UserContent[] = [],
		fields: Partial<UserMessage> = {},
	): UserMessage {
		const startedAtMs = this.tick();
		return this.push<UserMessage>({
			id: this.nextId("user"),
			kind: "user_message",
			clientId: this.nextId("client"),
			startedAtMs,
			completedAtMs: startedAtMs,
			content:
				typeof text === "string" ? [{ type: "text", text }, ...extra] : text,
			...fields,
		});
	}

	agent(text: string, fields: Partial<AgentMessage> = {}): AgentMessage {
		const startedAtMs = this.tick();
		return this.push<AgentMessage>({
			id: this.nextId("agent"),
			kind: "agent_message",
			startedAtMs,
			completedAtMs: startedAtMs + 1,
			text,
			...fields,
		});
	}

	reasoning(text: string, fields: Partial<Reasoning> = {}): Reasoning {
		const startedAtMs = this.tick();
		return this.push<Reasoning>({
			id: this.nextId("reasoning"),
			kind: "reasoning",
			startedAtMs,
			completedAtMs: startedAtMs + 1,
			text,
			...fields,
		});
	}

	tool(
		fields: Pick<ToolCall, "title" | "toolKind" | "toolName"> &
			Partial<ToolCall>,
	): ToolCall {
		const startedAtMs = this.tick();
		const { status = "completed", ...rest } = fields;
		return this.push<ToolCall>({
			id: this.nextId("tool"),
			kind: "tool_call",
			startedAtMs,
			...(status === "running" ? {} : { completedAtMs: startedAtMs + 1 }),
			status,
			content: [],
			...rest,
		});
	}

	plan(entries: Plan["entries"]): Plan {
		return this.push<Plan>({
			id: this.nextId("plan"),
			kind: "plan",
			startedAtMs: this.tick(),
			entries,
		});
	}

	approval(
		fields: Pick<ApprovalRequest, "title" | "status"> &
			Partial<ApprovalRequest>,
	): ApprovalRequest {
		return this.push<ApprovalRequest>({
			id: this.nextId("approval"),
			kind: "approval_request",
			targetItemId: null,
			startedAtMs: this.tick(),
			...fields,
		});
	}

	notice(noticeKind: Notice["noticeKind"], text?: string): Notice {
		return this.push<Notice>({
			id: this.nextId("notice"),
			kind: "notice",
			noticeKind,
			startedAtMs: this.tick(),
			...(text ? { text } : {}),
		});
	}

	unknown(kind: string): Item {
		return this.push<Item>({
			id: this.nextId("unknown"),
			kind,
			startedAtMs: this.tick(),
		});
	}

	/** A time after everything written so far, for a story that stops the clock there. */
	later(seconds: number): number {
		return this.clock + seconds * 1000;
	}

	/** Text the agent is still writing for `itemId`. */
	stream(itemId: string, append: string): this {
		this.deltas.push({ type: "text", itemId, append });
		return this;
	}

	envelopes(): Envelope[] {
		let seq = 0;
		const ts = START_MS;
		const durable: Envelope[] = this.events.map((event) => ({
			v: 1,
			sessionId: STORY_SESSION_ID,
			ts,
			cursor: { epoch: EPOCH, seq: ++seq },
			event,
		}));
		const live: Envelope[] = this.deltas.map((delta) => ({
			v: 1,
			sessionId: STORY_SESSION_ID,
			ts,
			delta,
		}));
		return [...durable, ...live];
	}

	snapshot(): SessionSnapshot {
		return reduceMany(emptySnapshot(), this.envelopes());
	}
}

export const LONG_TEXT =
	"The settings page renders its theme switch inside a card that also holds the language picker, so when the label is long the switch moves under the label and the card grows taller than the other cards in the same row. I kept the grid, moved the switch to the end of the row and let the label wrap, which keeps every card the same height in each locale we ship.";

const MARKDOWN_REPLY = `## Dark mode toggle

I added the toggle to **Settings → Appearance** and wired it to the theme store.

- The choice is saved in \`localStorage\` under \`theme\`.
- The first paint reads the saved value, so there is no flash.
- See [#4821](https://github.com/acme/web/pull/4821) and [the design notes](https://example.com/design/dark-mode).

| File | Change | Lines |
| --- | --- | --- |
| \`src/settings/Appearance.tsx\` | New toggle row | +42 |
| \`src/theme/store.ts\` | Persist the choice | +18 −3 |
| \`src/theme/${"x".repeat(60)}.ts\` | Long file name | +1 |

\`\`\`ts
export function useTheme() {
	const [theme, setTheme] = useState<Theme>(() => readSavedTheme() ?? "system");
	useEffect(() => document.documentElement.classList.toggle("dark", theme === "dark"), [theme]);
	return [theme, setTheme] as const;
}
\`\`\`

\`\`\`mermaid
flowchart LR
  Toggle --> Store --> LocalStorage
  Store --> Document
\`\`\`
`;

const DIFF_OLD = `export function Appearance() {
	return <LanguagePicker />;
}
`;
const DIFF_NEW = `export function Appearance() {
	return (
		<>
			<LanguagePicker />
			<ThemeToggle />
		</>
	);
}
`;

const TERMINAL_OUTPUT = `$ bun test src/theme
bun test v1.3.0

src/theme/store.test.ts:
✓ saves the choice [0.41ms]
✓ reads the saved choice on start [0.22ms]
✓ falls back to the system theme [0.18ms]

 3 pass
 0 fail
Ran 3 tests across 1 file. [38.00ms]`;

function imageTag(name: string): string {
	return formatAttachmentTag({
		path: `${WORKSPACE_ATTACHMENTS_DIR}/${name}`,
		type: "image/svg+xml",
	});
}

export const STORY_WORKTREE = "/home/dev/acme-web";

/** A plain picture whose colour follows the file name, as base64. */
export function storyImageBase64(path: string): string {
	const hue =
		[...path].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="hsl(${hue} 45% 40%)"/><rect x="40" y="40" width="240" height="320" rx="16" fill="hsl(${hue} 45% 75%)"/><rect x="320" y="40" width="280" height="40" rx="8" fill="hsl(${hue} 45% 75%)"/></svg>`;
	return btoa(svg);
}

function pastedBlock(text: string): string {
	const lines = text.split("\n");
	return [
		`<pasted_text lines="${lines.length}">`,
		...lines,
		"</pasted_text>",
	].join("\n");
}

const STACK_TRACE = Array.from(
	{ length: 40 },
	(_, index) =>
		`    at renderWithHooks (node_modules/react-dom/cjs/react-dom.development.js:${16300 + index}:18)`,
).join("\n");

export function emptyChat(): ChatScript {
	return new ChatScript();
}

export function automationChat(): ChatScript {
	const chat = new ChatScript({ status: "idle", harness: "codex-acp" });
	chat.turn();
	chat.user(
		"Update the incident report and remind me to review the rollout on Monday.",
	);
	chat.tool({
		title: "Edit incident-report.html",
		toolKind: "edit",
		toolName: "Edit",
		content: [
			{
				type: "diff",
				path: "incident-report.html",
				oldText: "<p>Rollout in progress</p>",
				newText: "<p>Rollout complete</p>",
			},
		],
	});
	chat.agent(
		'Updated the incident report. I scheduled a review for **Monday at 9 AM**.\n\n\uE200genui\uE202{"display_automation":{"automation_id":"Automation_0123456789abcdef0123456789abcdef"}}\uE201',
	);
	return chat;
}

export function resumedAutomationChat(): ChatScript {
	const chat = new ChatScript({ status: "running", harness: "codex-acp" });
	chat.turn("running");
	chat.user("Send me the release notes every Friday.");
	chat.agent(
		'Scheduled a weekly summary for Fridays.\n\n\uE200genui\uE202{"display_automation":',
		{
			completedAtMs: undefined,
		},
	);
	return chat;
}

export function automationListChat(): ChatScript {
	const chat = new ChatScript({ status: "idle", harness: "codex-acp" });
	chat.turn();
	chat.user("Where can I see all my scheduled tasks?");
	chat.agent('\uE200genui\uE202{"list_automations":{}}\uE201');
	return chat;
}

export function interruptedChat(continuation?: UserContent[]): ChatScript {
	const chat = new ChatScript();
	chat.turn("interrupted", { kind: "host_stopped", message: "Paradev closed" });
	chat.user("Fix the dark mode toggle and run the settings tests.");
	chat.agent("I fixed the toggle. I’ll run the settings tests now.");
	if (continuation) {
		chat.turn();
		chat.user(continuation);
		chat.agent("All 12 settings tests passed.");
	}
	return chat;
}

export function shortChat(): ChatScript {
	const chat = new ChatScript();
	chat.turn();
	chat.user("Add a dark mode toggle to the settings page.");
	chat.reasoning(
		"The theme store already has a setter, so the toggle only needs a row in Appearance.",
	);
	chat.tool({
		title: "Read src/settings/Appearance.tsx",
		toolKind: "read",
		toolName: "Read",
		locations: [{ path: "src/settings/Appearance.tsx" }],
	});
	chat.tool({
		title: "Edit src/settings/Appearance.tsx",
		toolKind: "edit",
		toolName: "Edit",
		locations: [{ path: "src/settings/Appearance.tsx" }],
		content: [
			{
				type: "diff",
				path: "src/settings/Appearance.tsx",
				oldText: DIFF_OLD,
				newText: DIFF_NEW,
			},
		],
	});
	chat.agent(
		"Done. The toggle is in **Settings → Appearance** and it follows the system theme until you pick one.",
	);
	return chat;
}

/** Every item kind in packages/chat, in the turns a user can meet them in. */
export function everyKindChat(): ChatScript {
	const chat = new ChatScript({
		...STORY_SESSION,
		status: "running",
		queuePaused: true,
	});

	chat.turn();
	chat.user(
		`${withQuotedReplies(
			["The first paint reads the saved value, so there is no flash."],
			`Can you check this on the narrow layout too? ${imageTag("settings-narrow.svg")} ${imageTag("settings-wide.svg")}`,
		)}\n\n${pastedBlock(`TypeError: Cannot read properties of undefined (reading 'theme')\n${STACK_TRACE}`)}`,
		[
			{
				type: "attachment",
				attachmentId: "attachment-1",
				name: "design-review-notes.pdf",
				mimeType: "application/pdf",
				sizeBytes: 482_113,
			},
		],
	);
	chat.agent(MARKDOWN_REPLY, { model: "sonnet" });

	chat.turn();
	chat.user("Run the tests and fix anything that fails.");
	chat.reasoning(
		"I should run the theme tests first, then look at the failing snapshot.",
		{
			summary: "Planning the test run",
		},
	);
	chat.plan([
		{ text: "Run the theme tests", status: "completed" },
		{ text: "Fix the failing snapshot", status: "in_progress" },
		{ text: "Check the narrow layout at 320 px", status: "pending" },
	]);
	chat.tool({
		title: "Read src/theme/store.ts",
		toolKind: "read",
		toolName: "Read",
		locations: [{ path: "src/theme/store.ts", line: 12 }],
	});
	chat.tool({
		title: "Search for useTheme",
		toolKind: "search",
		toolName: "Grep",
		content: [
			{
				type: "text",
				text: "src/theme/store.ts\nsrc/settings/Appearance.tsx\nsrc/app/layout.tsx",
			},
		],
	});
	const testRun = chat.tool({
		title: "bun test src/theme",
		toolKind: "execute",
		toolName: "Bash",
		content: [
			{
				type: "terminal",
				command: "bun test src/theme",
				output: TERMINAL_OUTPUT,
				exitCode: 0,
			},
		],
	});
	chat.approval({
		title: "bun test src/theme",
		targetItemId: testRun.id,
		status: "answered",
		decision: { type: "accept" },
	});
	chat.tool({
		title: "bun run lint",
		toolKind: "execute",
		toolName: "Bash",
		status: "failed",
		content: [
			{
				type: "terminal",
				command: "bun run lint",
				output: `src/theme/store.ts:4:10 lint/style/noUnusedImports\n  ${LONG_PATH}\nFound 1 error.`,
				exitCode: 1,
			},
		],
	});
	chat.tool({
		title: "Edit src/theme/store.ts",
		toolKind: "edit",
		toolName: "Edit",
		content: [
			{
				type: "diff",
				path: "src/theme/store.ts",
				oldText: DIFF_OLD,
				newText: DIFF_NEW,
			},
		],
	});
	chat.tool({
		title: "Delete src/theme/legacy.ts",
		toolKind: "delete",
		toolName: "Bash",
		content: [
			{
				type: "diff",
				path: "src/theme/legacy.ts",
				oldText: DIFF_OLD,
				newText: "",
				deleted: true,
			},
		],
	});
	chat.tool({
		title: "Move theme.css to styles/theme.css",
		toolKind: "move",
		toolName: "Bash",
	});
	chat.tool({ title: "Think", toolKind: "think", toolName: "Think" });
	chat.tool({
		title: "Fetch https://example.com/design/dark-mode",
		toolKind: "fetch",
		toolName: "WebFetch",
		content: [
			{
				type: "text",
				text: "Dark surfaces use the same contrast ratio as light ones.",
			},
		],
	});
	chat.tool({
		title: "create_issue",
		toolKind: "other",
		toolName: "mcp__tracker__create_issue",
		mcpServer: { name: "tracker", tool: "create_issue" },
		rawInput: { title: "Check dark mode on narrow panes" },
	});
	chat.tool({
		title: "Write src/theme/old-store.ts",
		toolKind: "edit",
		toolName: "Write",
		status: "declined",
	});
	chat.tool({
		title: "bun run e2e",
		toolKind: "execute",
		toolName: "Bash",
		status: "canceled",
	});
	const subagent = chat.tool({
		title: "Check the narrow layout",
		toolKind: "other",
		toolName: "Task",
		subagent: true,
		subagentStatus: "idle",
		rawInput: {
			description: "Check the narrow layout",
			prompt: "Open the settings page at 320 px and report any overflow.",
		},
	});
	const child = chat.tool({
		title: "Read src/settings/Settings.css",
		toolKind: "read",
		toolName: "Read",
		parentItemId: subagent.id,
	});
	chat.agent(
		"The theme row fits at 320 px. The language picker label wraps to two lines.",
		{
			parentItemId: subagent.id,
		},
	);
	void child;
	chat.approval({
		title: "Which layout should the narrow settings page use?",
		status: "answered",
		form: {
			message:
				"The settings cards do not fit side by side on a narrow pane. Which layout should the narrow settings page use when the pane is under 480 px wide, and should the theme toggle stay at the top of the Appearance card or move to the end of it?",
			fields: [
				{
					id: "layout",
					title: "Layout",
					input: "single",
					options: [
						{ value: "stack", label: "Stack the cards" },
						{ value: "tabs", label: "Put each card in a tab" },
					],
				},
				{ id: "note", title: "Anything else?", input: "text" },
			],
		},
		decision: {
			type: "form",
			values: {
				layout: "stack",
				note: "Keep the theme toggle at the top of the card in every layout.",
			},
		},
	});
	chat.notice("compaction", "Summarized 48 earlier messages to free context.");
	chat.notice("config_change", "Model changed to Opus.");
	chat.notice("info", "The agent restarted after an update.");
	chat.notice(
		"error",
		"The agent lost its connection to the host and reconnected.",
	);
	chat.unknown("web_search_results");
	chat.agent("The tests pass and lint is clean.");

	chat.turn("failed", {
		kind: "network",
		message:
			"Connection error: the request to the model provider timed out after 600 seconds.",
	});
	chat.user("Now update the screenshots in the docs.");
	chat.agent("I'll start with the settings page screenshot.");

	chat.turn("interrupted");
	chat.user("Also run the e2e suite.");
	chat.tool({
		title: "bun run e2e",
		toolKind: "execute",
		toolName: "Bash",
		status: "canceled",
	});

	chat.turn("running");
	chat.user("Commit the change and push it.");
	const push = chat.tool({
		rawInput: { command: "git push origin dark-mode" },
		title: "git push origin dark-mode",
		toolKind: "execute",
		toolName: "Bash",
		status: "running",
	});
	chat.approval({
		title: "git push origin dark-mode",
		targetItemId: push.id,
		status: "pending",
		reason: "Pushing changes a shared branch.",
	});
	chat.approval({
		title: "Which branch should I push to?",
		status: "pending",
		form: {
			message: "Which branch should I push to?",
			fields: [
				{
					id: "branch",
					input: "single",
					options: [
						{
							value: "dark-mode",
							label: "dark-mode",
							description: "The branch you are on",
						},
						{ value: "main", label: "main" },
					],
				},
			],
		},
	});
	chat.user("Then open a pull request.", [], { queued: true });
	chat.user(LONG_TEXT, [], { queued: true });
	return chat;
}

/** The agent read a file and has sent nothing since: no call, reply or thought is open. */
export function thinkingChat(): ChatScript {
	const chat = shortChat();
	chat.turn("running");
	chat.user("Now add a test for the saved choice.");
	chat.tool({
		title: "Read src/theme/store.ts",
		toolKind: "read",
		toolName: "Read",
		locations: [{ path: "src/theme/store.ts" }],
	});
	return chat;
}

/** A turn that is still running, with text the agent is writing now. */
export function streamingChat(): ChatScript {
	const chat = shortChat();
	chat.turn("running");
	chat.user("Now add a test for the saved choice.");
	chat.reasoning("I'll add the test next to the store.");
	const reply = chat.agent("", { completedAtMs: undefined });
	chat.stream(
		reply.id,
		"Adding a test in `src/theme/store.test.ts` that saves **dark**, reloads the store and",
	);
	return chat;
}

/** `turns` turns of four rows each, so the transcript windows its rows. */
export function longChat(turns = 130): ChatScript {
	const chat = new ChatScript();
	for (let index = 1; index <= turns; index++) {
		chat.turn();
		chat.user(
			`Step ${index}: tighten the spacing in card ${index} of the settings page.`,
		);
		chat.tool({
			title: `Edit src/settings/cards/Card${index}.tsx`,
			toolKind: "edit",
			toolName: "Edit",
		});
		chat.tool({
			title: "bun test src/settings",
			toolKind: "execute",
			toolName: "Bash",
		});
		chat.agent(
			`Card ${index} now uses the 12 px gap. ${index % 10 === 0 ? LONG_TEXT : ""}`,
		);
	}
	return chat;
}

/** Long text, one unbroken path, and empty optional fields in every row kind. */
export function stressChat(): ChatScript {
	const chat = new ChatScript({ status: "idle", harness: "claude" });
	chat.turn();
	chat.user(`${LONG_TEXT} ${LONG_TEXT}`);
	chat.user(LONG_PATH);
	chat.reasoning(LONG_PATH);
	chat.tool({
		title: LONG_PATH,
		toolKind: "read",
		toolName: "Read",
		locations: [{ path: LONG_PATH }],
	});
	chat.tool({
		title: `cat ${LONG_PATH}`,
		toolKind: "execute",
		toolName: "Bash",
		content: [
			{
				type: "terminal",
				command: `cat ${LONG_PATH}`,
				output: LONG_PATH.repeat(3),
				exitCode: 0,
			},
		],
	});
	chat.tool({
		title: `Edit ${LONG_PATH}`,
		toolKind: "edit",
		toolName: "Edit",
		content: [
			{
				type: "diff",
				path: LONG_PATH,
				oldText: null,
				newText: `const path = "${LONG_PATH}";\n`,
			},
		],
	});
	chat.plan([
		{ text: LONG_TEXT, status: "completed" },
		{ text: LONG_PATH, status: "in_progress" },
	]);
	chat.approval({
		title: LONG_TEXT,
		status: "answered",
		options: [{ optionId: "allow", label: LONG_TEXT, kind: "allow_once" }],
		decision: { type: "option", optionId: "allow" },
	});
	chat.approval({
		title: LONG_PATH,
		status: "answered",
		form: {
			message: `${LONG_TEXT} ${LONG_PATH}`,
			fields: [
				{
					id: "choice",
					title: LONG_TEXT,
					input: "single",
					options: [{ value: "a", label: LONG_PATH }],
				},
			],
		},
		decision: { type: "form", values: { choice: "a" } },
	});
	chat.notice("error", LONG_PATH);
	chat.notice("info");
	chat.agent(`${LONG_TEXT}\n\n\`${LONG_PATH}\`\n\n${LONG_PATH}`);
	chat.endTurn("failed", { message: LONG_PATH, detail: LONG_TEXT });
	return chat;
}

export function outboxEntry(
	text: string,
	state: OutboxEntry["state"],
	clientId: string,
): OutboxEntry {
	return {
		commandId: `command-${clientId}`,
		clientId,
		content: [{ type: "text", text }],
		state,
		attempts: state === "failed" ? 5 : 1,
		lastError: state === "failed" ? "The host did not answer." : null,
	};
}

export const BEFORE = "Before\n\n| Item | Count |\n| --- | ---: |\n| A | 1 |";
export const AFTER =
	"After\n\n| Item | Count |\n| --- | ---: |\n| A | 2 |\n\n```python\nif ready:\n    run()\n```";

export function multipartChat(
	status: "running" | "interrupted" | "completed" = "completed",
) {
	const chat = new ChatScript().turn("running");
	chat.user("Compare the two inventory snapshots and show the command.");
	chat.agent(BEFORE);
	chat.reasoning("Check the new count before reporting it.");
	chat.tool({
		title: "Read inventory.csv",
		toolKind: "read",
		toolName: "Read",
	});
	chat.agent(AFTER);
	chat.tool({ title: "Read runner.py", toolKind: "read", toolName: "Read" });
	if (status === "running") {
		const reply = chat.agent("", { completedAtMs: undefined });
		return chat.stream(reply.id, "Checking ").stream(reply.id, "the runner");
	}
	if (status === "completed") chat.agent("Done.");
	return chat.endTurn(status);
}

export function previousRepliesChat() {
	const chat = new ChatScript().turn();
	chat.user("How many items were in stock yesterday?");
	chat.agent("Yesterday’s inventory showed one item.");
	chat.turn();
	chat.user("And today?");
	chat.agent("Today’s inventory shows two items.");
	chat.turn();
	chat.user("What changed?");
	chat.agent("Stock increased by one item.");
	return chat;
}
