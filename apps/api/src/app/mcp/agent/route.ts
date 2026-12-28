import { createHash } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CHANNEL_MESSAGE_MAX_LENGTH } from "@superset/shared/channels";
import { createCaller } from "@superset/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createContext } from "@/trpc/context";

const TURN_TOKEN_HEADER = "x-agent-turn-token";

type Caller = ReturnType<typeof createCaller>;

async function result(run: () => Promise<unknown>) {
	try {
		const value = await run();
		return {
			content: [{ type: "text" as const, text: JSON.stringify(value ?? null) }],
		};
	} catch (error) {
		const message =
			error instanceof TRPCError || error instanceof Error
				? error.message
				: String(error);
		return {
			isError: true,
			content: [{ type: "text" as const, text: message }],
		};
	}
}

/** The tools a Dev's main session uses, each acting under the caller's turn token. */
function devToolsServer(caller: Caller): McpServer {
	const tools = caller.devTools;
	const server = new McpServer({ name: "dev", version: "1.0.0" });
	server.registerTool(
		"reply",
		{
			description: `Post a message as yourself. \`target\` is the reply_to of the message you are answering (channel:<id> or channel:<id>/thread:<id>). Use it for every answer; people see nothing else you write. \`body\` holds at most ${CHANNEL_MESSAGE_MAX_LENGTH} characters; post a longer answer as several replies.`,
			inputSchema: {
				target: z.string(),
				body: z.string().max(CHANNEL_MESSAGE_MAX_LENGTH),
			},
		},
		(args) => result(() => tools.reply(args)),
	);
	server.registerTool(
		"list_work",
		{
			description:
				"The Paradev tasks you work on, newest first: taskId, slug (e.g. SUPER-12), title, status, pull request, a short summary of the latest report, and your sessions on each (writer or reviewer; queued, running, done, failed or stopped).",
			inputSchema: {},
		},
		() => result(() => tools.listWork()),
	);
	server.registerTool(
		"read_task",
		{
			description:
				"One task in full: its description, pull request, and each of your sessions on it with what it last reported.",
			inputSchema: { taskId: z.string() },
		},
		(args) => result(() => tools.readTask(args)),
	);
	server.registerTool(
		"start_task",
		{
			description:
				"Delegate work that needs code or a machine. It becomes a Paradev task that people can see, worked on by a session on its own box. Pass a title for new work (short and imperative, about 4-5 words; the detail goes in instructions), or the taskId of an existing task (one from list_work, or one someone assigned you) to work on that instead. role `writer` changes code and opens a pull request; `reviewer` reviews the pull request of an existing task (pass its taskId). A task has one writer at a time. Give complete instructions: the session knows only the task and what you write. It reports back to you when it finishes.",
			inputSchema: {
				taskId: z.string().optional(),
				title: z.string().optional(),
				instructions: z.string(),
				role: z.enum(["writer", "reviewer"]).optional(),
				environmentId: z.string().optional(),
			},
		},
		(args) => result(() => tools.startTask(args)),
	);
	server.registerTool(
		"message_task",
		{
			description:
				"Send more instructions to the task's latest writer session (or reviewer, with role), such as review feedback. It reports back again when done.",
			inputSchema: {
				taskId: z.string(),
				text: z.string(),
				role: z.enum(["writer", "reviewer"]).optional(),
			},
		},
		(args) => result(() => tools.messageTask(args)),
	);
	server.registerTool(
		"stop_task",
		{
			description:
				"Stop your sessions on a task that is no longer wanted. The task itself stays.",
			inputSchema: { taskId: z.string() },
		},
		(args) => result(() => tools.stopTask(args)),
	);
	server.registerTool(
		"remember",
		{
			description:
				"Keep a note for later, across all your conversations: a preference, a decision, a fact about the team.",
			inputSchema: { content: z.string() },
		},
		(args) => result(() => tools.remember(args)),
	);
	server.registerTool(
		"recall",
		{
			description: "Your notes, newest first; `query` filters by text.",
			inputSchema: { query: z.string().optional() },
		},
		(args) => result(() => tools.recall(args)),
	);
	server.registerTool(
		"list_environments",
		{
			description:
				"The environments (repositories) a task can run in, and which is your default.",
			inputSchema: {},
		},
		() => result(() => tools.listEnvironments()),
	);
	server.registerTool(
		"read_channel",
		{
			description:
				"Read a channel or thread you can read for this turn: who said what, oldest first. `channel` is a name (#roster) or a reply_to target (channel:<id> or channel:<id>/thread:<id>). Read before answering when the message refers to earlier talk. For more, pass the returned `before`. Top-level messages give each thread's target and reply count.",
			inputSchema: {
				channel: z.string(),
				before: z.number().int().positive().optional(),
				limit: z.number().int().min(1).max(50).optional(),
			},
		},
		(args) => result(() => tools.readChannel(args)),
	);
	server.registerTool(
		"channel_tasks",
		{
			description:
				"What a channel's Tasks tab shows: the tasks of its Paradev project (slug, title, status, assignee, pull request), or the issues of its Linear project (identifier, title, status, assignee, url). `channel` is a name or a reply_to target.",
			inputSchema: { channel: z.string() },
		},
		(args) => result(() => tools.channelTasks(args)),
	);
	server.registerTool(
		"pages_publish",
		{
			description:
				"Publish a self-contained HTML document as a Paradev page and return its URL. The page is recorded as the person you are working for. Pass pageId to add a version to one of your owner's pages; for anyone else you can only make new pages. Inline all CSS and JS: no network, no eval, no external scripts.",
			inputSchema: {
				html: z.string().min(1),
				title: z.string().optional(),
				description: z.string().optional(),
				label: z.string().optional(),
				pageId: z.string().optional(),
				visibility: z.enum(["org", "just_me"]).optional(),
			},
		},
		({ html, ...rest }) =>
			result(async () => {
				const bytes = Buffer.from(html, "utf8");
				const staged = await caller.page.assets.upload({
					kind: "document",
					name: "page.html",
					contentType: "text/html",
					sizeBytes: bytes.length,
					sha256: createHash("sha256").update(bytes).digest("hex"),
				});
				if (staged.upload) {
					const response = await fetch(staged.upload.url, {
						method: "PUT",
						headers: staged.upload.headers,
						body: bytes,
					});
					if (!response.ok) {
						throw new Error(`Uploading the page failed (${response.status})`);
					}
				}
				return caller.page.publish({
					...rest,
					fileId: staged.fileId,
					filename: "page.html",
				});
			}),
	);
	server.registerTool(
		"pages_list",
		{
			description:
				"Your owner's pages, newest first; `search` matches title or slug. Empty when you work for someone else.",
			inputSchema: { search: z.string().optional() },
		},
		(args) =>
			result(() =>
				caller.page.listPaginated(args.search ? { search: args.search } : {}),
			),
	);
	server.registerTool(
		"pages_pull",
		{
			description:
				"One of your owner's pages: its details and a downloadUrl for the HTML of a version (the served one by default). Address it by id or slug.",
			inputSchema: {
				id: z.string().optional(),
				slug: z.string().optional(),
				version: z.number().int().optional(),
			},
		},
		(args) => result(() => caller.page.pull(args)),
	);
	server.registerTool(
		"routine_update",
		{
			description:
				"Your routines: things that wake you later on their own. Use it when someone wants something on a schedule ('every weekday at 9'), later ('in 3 minutes', 'tomorrow at noon'), or whenever something happens ('when a PR opens in owner/repo', 'when someone posts in #roster'). mode view lists them; create makes one; update changes one (enabled true resumes it); pause stops one. You can't delete routines; people can. A routine runs at most once an hour, for the person who asked, and you answer it at reply_to. Ask for their time zone if you don't know it. Update a routine instead of making a second one for the same ask.",
			inputSchema: {
				mode: z.enum(["view", "create", "update", "pause"]),
				routine_id: z.string().optional(),
				reply_to: z
					.string()
					.optional()
					.describe(
						"create: where its runs answer, usually the reply_to of the message you are answering.",
					),
				title: z
					.string()
					.optional()
					.describe("A short name, like 'Standup digest'."),
				prompt: z
					.string()
					.optional()
					.describe(
						"What to do when it runs, as an instruction to yourself: 'Tell Satya what merged in owner/repo yesterday.'",
					),
				schedule: z
					.object({
						start: z
							.string()
							.describe(
								"The first run, ISO 8601 with offset: 2026-10-29T09:00:00-07:00.",
							),
						repeat: z
							.string()
							.optional()
							.describe(
								"An RRULE body such as FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0. Leave it out to run once.",
							),
						timezone: z
							.string()
							.describe("IANA time zone, like America/Los_Angeles."),
					})
					.optional()
					.describe(
						"When it runs. Leave it out for a routine that only watches.",
					),
				watch_channels: z
					.array(z.string())
					.optional()
					.describe(
						"Channel names to watch, like ['roster']. Each new message there wakes you.",
					),
				include_thread_replies: z.boolean().optional(),
				watch_events: z
					.array(z.record(z.string(), z.unknown()))
					.optional()
					.describe(
						'Events from connected tools. GitHub: {"kind":"github","event":"pull_request.opened","repositories":{"mode":"list","ids":["owner/name"]}}. Other GitHub events include pull_request.merged, pull_request.closed, push_to_branch, checks_completed, pr_review_submitted.any, issue_comment, release.published.',
					),
				enabled: z.boolean().optional(),
			},
		},
		(args) =>
			result(() => {
				if (args.mode === "view") return tools.listRoutines();
				const changes = {
					title: args.title,
					prompt: args.prompt,
					...(args.schedule
						? {
								schedule: {
									start: args.schedule.start,
									repeat: args.schedule.repeat ?? null,
									timezone: args.schedule.timezone,
								},
							}
						: {}),
					watchChannels: args.watch_channels,
					includeThreadReplies: args.include_thread_replies,
					watchEvents: args.watch_events as never,
					enabled: args.enabled,
				};
				if (args.mode === "create") {
					return tools.createRoutine({
						...changes,
						replyTo: args.reply_to ?? "",
					});
				}
				if (!args.routine_id) throw new Error(`${args.mode} needs routine_id`);
				return tools.updateRoutine(
					args.mode === "pause"
						? { routineId: args.routine_id, enabled: false }
						: { ...changes, routineId: args.routine_id },
				);
			}),
	);
	return server;
}

async function handle(req: Request): Promise<Response> {
	if (!req.headers.get(TURN_TOKEN_HEADER)) {
		return Response.json({ error: "No turn token." }, { status: 401 });
	}
	const context = await createContext({ req, resHeaders: new Headers() });
	const server = devToolsServer(createCaller(context));
	const transport = new WebStandardStreamableHTTPServerTransport();
	await server.connect(transport);
	return transport.handleRequest(req);
}

export const maxDuration = 300;

export { handle as GET, handle as POST, handle as DELETE };
