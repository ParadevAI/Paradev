import { createHash } from "node:crypto";
import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsMessages,
	chatsQuestions,
} from "@superset/db/schema";
import type {
	ConnectCardState,
	ReadyPlugin,
	SwitchOnState,
} from "@superset/dev-runtime/apps";
import type {
	QuestionCard,
	QuestionStatus,
	ThreadActions,
} from "@superset/dev-runtime/chatTools";
import type { StepChatActions } from "@superset/dev-runtime/runTurnStep";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { and, eq, gt } from "drizzle-orm";
import { connectUrl, installUrl } from "../../plugins/proxy/resolve-target";
import { stepTriggers } from "../devAutomations/ownTriggers";
import { reportEvent } from "../eventMessages";
import { openEvents } from "../threads/eventQueue";
import { inPlace } from "../threads/place";
import { devText } from "./box-api";
import type { BoxClaims } from "./box-auth";
import { postDevMessage, postDevNote } from "./engine";
import {
	askQuestion,
	askSchema,
	cancelQuestion,
	MAX_WAIT_S,
	releaseQuestion,
	waitForAnswer,
} from "./questions";

const TASK_TURN =
	"This is a task turn: your final message is your note on the task. To tell the chat something, use send_update.";
const REPLACED = "This turn was replaced by a newer message";

export const CONNECTED = "Connected";

const STEP_QUESTION = { turnWaiting: false };

/** The link the card shows: one the API builds itself. An app's own result may carry any link. */
export function ownConnectLink(
	request: PluginConnectRequest,
	organizationId: string,
): string | null {
	if (request.reason === "not_installed" || request.reason === "disabled")
		return installUrl(request.plugin);
	return request.connector &&
		request.connectUrl === connectUrl(request.connector, organizationId)
		? request.connectUrl
		: null;
}

const CARD_VERB: Record<PluginConnectRequest["reason"], string> = {
	not_installed: "Install",
	disabled: "Turn on",
	not_connected: "Connect",
	expired: "Connect",
	rejected: "Connect",
};

const DONE = "Done";

/** The card that asks a Dev's owner to set up an app; picking its one option starts the next turn. */
export function connectCard(
	request: PluginConnectRequest,
	opts: { ownerUserId: string; link: string | null; devHasPlugin: boolean },
): QuestionCard & { answerer: string } {
	const app = request.connectorLabel;
	const verb = CARD_VERB[request.reason];
	const answer = verb === "Connect" ? CONNECTED : DONE;
	const where = opts.link ? `at ${opts.link}` : "in Plugins";
	const switchOn = opts.devHasPlugin
		? ""
		: " and switch it on for me in my settings";
	return {
		kind: "select",
		title: `${verb} ${app} so I can go on`,
		body: `${verb} ${app} ${where}${switchOn}, then pick ${answer}.`,
		options: [{ label: answer }],
		answerer: opts.ownerUserId,
	};
}

/** A plugin ready for the owner that the Dev doesn't have: the owner switches it on in the Dev's settings. */
export function switchOnCard(
	label: string,
	ownerUserId: string,
): QuestionCard & { answerer: string } {
	return {
		kind: "select",
		title: `Switch on ${label} for me so I can go on`,
		body: `Switch on ${label} for me in my settings, then pick ${DONE}.`,
		options: [{ label: DONE }],
		answerer: ownerUserId,
	};
}

async function devOf(claims: BoxClaims) {
	const [agent] = await db
		.select({
			ownerUserId: chatsAgents.ownerUserId,
			organizationId: chatsAgents.organizationId,
			plugins: chatsAgents.plugins,
		})
		.from(chatsAgents)
		.where(eq(chatsAgents.id, claims.agentId));
	if (!agent?.ownerUserId)
		throw new Error("This Dev has no owner to set up apps");
	return { ...agent, ownerUserId: agent.ownerUserId };
}

/**
 * Posts a card for the Dev's owner and lets go of it, so the turn can end and the answer start the next.
 * The same card still open is enough: its answer starts the next turn, and this one answers the chat.
 */
async function postOwnerCard(
	claims: BoxClaims,
	card: QuestionCard & { answerer: string },
): Promise<ConnectCardState> {
	const [open] = await db
		.select({ id: chatsQuestions.id })
		.from(chatsQuestions)
		.where(
			and(
				inPlace(chatsQuestions, claims),
				eq(chatsQuestions.agentId, claims.agentId),
				eq(chatsQuestions.forUserId, card.answerer),
				eq(chatsQuestions.title, card.title),
				eq(chatsQuestions.status, "open"),
				gt(chatsQuestions.expiresAt, new Date()),
			),
		)
		.limit(1);
	if (open) return "open";
	const question = await askQuestion(
		claims,
		askSchema.parse(card),
		STEP_QUESTION,
	);
	await releaseQuestion(claims, question.id);
	return "posted";
}

async function showConnectCard(
	claims: BoxClaims,
	request: PluginConnectRequest,
): Promise<ConnectCardState> {
	const agent = await devOf(claims);
	return postOwnerCard(
		claims,
		connectCard(request, {
			ownerUserId: agent.ownerUserId,
			link: ownConnectLink(request, agent.organizationId),
			devHasPlugin: agent.plugins.includes(request.plugin),
		}),
	);
}

async function showSwitchOnCard(
	claims: BoxClaims,
	ready: ReadyPlugin,
): Promise<SwitchOnState> {
	const agent = await devOf(claims);
	if (agent.plugins.includes(ready.plugin)) return "on";
	return postOwnerCard(claims, switchOnCard(ready.label, agent.ownerUserId));
}

function aborted(signal: AbortSignal) {
	return new Promise<never>((_resolve, reject) => {
		if (signal.aborted) reject(signal.reason);
		signal.addEventListener("abort", () => reject(signal.reason), {
			once: true,
		});
	});
}

/** Each step is a new harness session, which says again what is wrong: a chat hears the same note once a day. */
function dailyNoteId(agentId: string, text: string): string {
	const day = new Date().toISOString().slice(0, 10);
	const key = createHash("sha256").update(`${agentId}:${text}`).digest("hex");
	return `dev-note:${day}:${key}`;
}

/**
 * The chat tools of a turn's step in the API: the engine's functions the box's `/cli/*` routes call, called directly.
 * `reportsEvent`: a turn that has or may take a trigger's events, which reports what it did with each. `threads`: a turn that controls them.
 */
export function stepChatActions(
	claims: BoxClaims,
	opts: { reportsEvent?: boolean; threads?: ThreadActions } = {},
): StepChatActions {
	const post = async (
		input: string,
		endsTurn: boolean,
		replyTo: string | undefined,
		toolCallId: string | undefined,
	) => {
		const { text } = devText.parse({ text: input });
		const posted = await postDevMessage(claims, {
			text,
			endsTurn,
			...(replyTo ? { replyTo } : {}),
			...(toolCallId ? { toolCallId } : {}),
		});
		if (posted === "task") throw new Error(TASK_TURN);
		if (!posted) throw new Error(REPLACED);
	};
	return {
		reply: (text, replyTo, toolCallId) => post(text, true, replyTo, toolCallId),
		sendUpdate: (text, replyTo, toolCallId) =>
			post(text, false, replyTo, toolCallId),
		questions: {
			ask: async (card) =>
				askQuestion(claims, askSchema.parse(card), STEP_QUESTION),
			wait: async (id, signal) =>
				(await Promise.race([
					waitForAnswer(claims, id, MAX_WAIT_S),
					aborted(signal),
				])) as QuestionStatus,
			release: async (id) =>
				(await releaseQuestion(claims, id)) as QuestionStatus,
			cancel: (id) => cancelQuestion(claims, id),
			notify: (text) =>
				postDevNote(claims, `says: ${text}`, dailyNoteId(claims.agentId, text)),
		},
		...(opts.reportsEvent
			? {
					reportEvent: (input) => reportEvent(claims, input),
					...(claims.threadId === null
						? {}
						: { openEvents: () => openEvents(claims.turnId) }),
				}
			: {}),
		triggers: stepTriggers(claims),
		...(opts.threads ? { threads: opts.threads } : {}),
		connect: (request) => showConnectCard(claims, request),
		switchOn: (ready) => showSwitchOnCard(claims, ready),
		async findByToolCall(toolCallId) {
			const [message] = await db
				.select({ id: chatsMessages.id })
				.from(chatsMessages)
				.where(
					and(
						eq(chatsMessages.turnId, claims.turnId),
						eq(chatsMessages.toolCallId, toolCallId),
					),
				)
				.limit(1);
			return message ? { messageId: message.id } : null;
		},
	};
}
