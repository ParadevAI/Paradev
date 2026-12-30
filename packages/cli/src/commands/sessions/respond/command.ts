import { boolean, CLIError, string } from "@superset/cli-framework";
import { ToolError } from "@superset/tools";
import { withPendingRequests } from "@superset/tools/operations/sessions/pending-requests";
import { sessionsRespond } from "@superset/tools/operations/sessions/respond";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

const DECISION_FLAGS = [
	["allow", "allow"],
	["allowSession", "allow_session"],
	["decline", "decline"],
	["cancel", "cancel"],
] as const;

function parseFields(
	entries: readonly string[] | undefined,
): Record<string, string | string[]> | undefined {
	if (!entries?.length) return undefined;
	const fields: Record<string, string | string[]> = Object.create(null);
	for (const entry of entries) {
		const split = entry.indexOf("=");
		if (split < 1)
			throw new CLIError(
				`Invalid --field ${entry}`,
				"Pass --field FIELD_ID=ANSWER, once per question",
			);
		const id = entry.slice(0, split);
		const answer = entry.slice(split + 1);
		const earlier = fields[id];
		fields[id] = earlier === undefined ? answer : [earlier, answer].flat();
	}
	return fields;
}

export default command({
	description:
		"Answer what a blocked chat agent asks: a permission, a question or a sign-in link",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Chat session ID"),
		request: string().desc(
			"Request ID, as `agents wait`, `sessions list` and `sessions read` print it (optional when exactly one is pending)",
		),
		allow: boolean().desc("Allow it once; never a standing rule"),
		allowSession: boolean().desc(
			"Allow it until the session ends, when the request offers that",
		),
		decline: boolean().desc("Refuse it; the agent goes on"),
		cancel: boolean().desc("Dismiss it without an answer"),
		option: string().desc("Pick one of its options by ID or label"),
		answer: string()
			.variadic()
			.desc(
				"Answer its question with a choice's label or value, or free text. Repeat it when the question takes several choices",
			),
		field: string()
			.variadic()
			.desc(
				"FIELD_ID=ANSWER for a request with several questions. Repeat it per question",
			),
		message: string().desc(
			"With --decline or --cancel: tell the agent why. It gets this right after the decision",
		),
		commandId: string().desc(
			"UUID that makes a retry safe: the same one answers once and returns the first result",
		),
	},
	run: async ({ ctx, options }) => {
		const chosen = DECISION_FLAGS.filter(([flag]) => options[flag]);
		if (chosen.length > 1)
			throw new CLIError(
				"More than one answer was given",
				"Pass one of --allow, --allow-session, --decline, --cancel, --option, --answer or --field",
			);
		const fields = parseFields(options.field ?? undefined);
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		try {
			const result = await runOperation(
				sessionsRespond,
				{
					workspaceId: options.workspace,
					sessionId: options.session,
					requestId: options.request ?? undefined,
					decision: chosen[0]?.[1],
					option: options.option ?? undefined,
					answer: options.answer ?? undefined,
					fields,
					message: options.message ?? undefined,
					commandId: options.commandId ?? undefined,
				},
				tools,
			);
			return {
				...result,
				message: withPendingRequests(
					result.message,
					result.data.pendingRequests,
					{
						workspaceId: options.workspace,
						sessionId: options.session,
						host: options.host ?? undefined,
						local: options.local ?? undefined,
					},
				),
			};
		} catch (error) {
			if (error instanceof ToolError && error.data)
				throw new CLIError(error.message, error.hint, error.data);
			throw error;
		}
	},
});
