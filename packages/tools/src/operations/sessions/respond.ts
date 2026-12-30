import { visibleLine } from "@superset/shared/chat-session-text";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import {
	callSessions,
	sessionIdInput,
	workspaceSessionInput,
} from "./host-sessions";

const ANSWER_HINT =
	"Pass exactly one of: decision (allow, allow_session, decline, cancel), option, answer, or fields";

type Decisions = {
	decision?: "allow" | "allow_session" | "decline" | "cancel";
	option?: string;
	answer?: string[];
	fields?: Record<string, string | string[]>;
};

const DECISION_TYPES = {
	allow: "accept",
	allow_session: "accept_for_session",
	decline: "decline",
	cancel: "cancel",
} as const;

function requestAnswer({ decision, option, answer, fields }: Decisions) {
	const answers = [
		...(decision ? [{ type: DECISION_TYPES[decision] }] : []),
		...(option ? [{ type: "option" as const, option }] : []),
		...(answer?.length ? [{ type: "answer" as const, answer }] : []),
		...(fields && Object.keys(fields).length
			? [{ type: "form" as const, values: fields }]
			: []),
	];
	const [only] = answers;
	if (!only || answers.length > 1)
		throw new ToolError(
			only ? "More than one answer was given" : "Missing an answer",
			ANSWER_HINT,
		);
	return only;
}

export const sessionsRespond = defineOperation({
	name: "sessions_respond",
	cli: ["sessions", "respond"],
	title: "Answer chat request",
	description:
		"Answer what a blocked chat agent asks: a permission, a question, or a sign-in link. Read the request first, in `pendingRequests` of agents_wait, sessions_list or sessions_read. For a permission pass `decision` or `option`; for a question pass `answer`, or `fields` when it asks several. `allow` picks the request's own allow-once option and never a standing rule; `allow_session` works only when the request offers one that ends with the session. The first answer wins: a request that is already answered, stale or unknown fails and says which. Returns the `decision` the agent got and the `pendingRequests` still open. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
		requestId: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Request `id` from `pendingRequests`. May be omitted when exactly one is pending.",
			),
		decision: z
			.enum(["allow", "allow_session", "decline", "cancel"])
			.optional()
			.describe(
				"Decide a permission or sign-in. `decline` refuses and lets the agent go on; `cancel` dismisses the request. Both also close a question unanswered.",
			),
		option: z
			.string()
			.min(1)
			.optional()
			.describe("Pick one of the request's options by its id or label."),
		answer: z
			.array(z.string().min(1))
			.optional()
			.describe(
				"Answer a request with one question: a choice's label or value, or free text when it takes text. Several only when the question takes several.",
			),
		fields: z
			.record(z.string(), z.union([z.string(), z.array(z.string())]))
			.optional()
			.describe(
				"Answers by field id, for a request that asks several questions.",
			),
		message: z
			.string()
			.optional()
			.describe(
				"With decline, cancel or a rejecting option: tells the agent why. It reaches the agent as a prompt right after the decision.",
			),
		commandId: z
			.string()
			.uuid()
			.optional()
			.describe(
				"Pass the same UUID when you retry a call whose result was lost: it answers once and returns the first result.",
			),
	}),
	async run(input, ctx) {
		const answer = requestAnswer(input);
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const result = await callSessions(
			() =>
				host.sessions.respond.mutate({
					workspaceId: input.workspaceId,
					sessionId: input.sessionId,
					requestId: input.requestId,
					answer,
					message: input.message,
					commandId: input.commandId,
				}),
			"paradev sessions respond",
		);
		if (!result.ok) {
			const open = result.pendingRequests.map(({ id }) => id);
			throw new ToolError(
				`${result.message} (${result.code})`,
				open.length
					? `Pending now: ${visibleLine(open.join(", "))}`
					: "Nothing is pending now. Read the chat with `paradev sessions read`",
				{
					error: { code: result.code, requestId: result.requestId },
					pendingRequests: result.pendingRequests,
				},
			);
		}
		const { ok: _ok, ...answered } = result;
		return { sessionId: input.sessionId, ...answered };
	},
	summary(output) {
		const told = output.message
			? output.message.queued
				? "; your message runs after this turn"
				: "; your message went to the agent"
			: "";
		return `Answered request ${visibleLine(output.requestId)}: ${output.answer}${told}`;
	},
});
