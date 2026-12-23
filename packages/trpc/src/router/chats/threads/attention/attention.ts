import { renderMentions } from "@superset/chats-core";
import { db, dbWs } from "@superset/db/client";
import {
	chatsAgents,
	chatsMessages,
	chatsQuestions,
	chatsThreadReads,
	chatsThreads,
	chatsTurns,
	tasks,
	users,
} from "@superset/db/schema";
import {
	and,
	asc,
	eq,
	gt,
	inArray,
	isNotNull,
	isNull,
	like,
	max,
	or,
} from "drizzle-orm";
import { runAt } from "../../tasks/chat-tasks";
import { type ChatTask, chatTasksByIds } from "../../tasks/task-store";
import {
	REPLY_HINT,
	runtimeForTurn,
	startRun,
	type TurnDeps,
} from "../../turns/engine";
import { formatTime, turnHeader } from "../../turns/turn-header";
import { mentionNames, taskChangeClientId, toUser } from "../../views";
import { inPlace, mainOf } from "../place";
import { threadLinkText } from "../threadLink";
import { taskNotDeleted } from "../threads";

type TurnRow = typeof chatsTurns.$inferSelect;
type Reader = Pick<typeof dbWs, "select">;

/**
 * What a thread's turn left for a person: a question, an event it reported as
 * told, a task it put back to do, or its error.
 */
type Asks = "asked" | "told" | "blocked" | "failed";

/** Threads that end this close together give one message in the main chat. */
export const JOIN_MS = 20_000;

/** Starts the prompt of a turn that tells the main chat; the thread turns it is for follow, as `<id>:<asks>`. */
const MARK = "threads-need-a-person:";
const ID_CHARS = 36;
const LINE_MAX = 300;

const oneLine = (text: string) => {
	const line = text.replace(/\s+/g, " ").trim();
	return line.length > LINE_MAX ? `${line.slice(0, LINE_MAX - 1)}…` : line;
};

const unanswered = and(
	inArray(chatsQuestions.status, ["open", "expired"]),
	isNull(chatsQuestions.answer),
);

/** To do, with no time at which it starts by itself. */
const waitsToBeDone = (found: ChatTask | undefined, now: Date) => {
	const at = found && runAt(found);
	return found?.status === "todo" && !(at && at > now);
};

/** Whether the turn put its thread's task back to do with no later time: the card that says so carries the turn. */
async function putTaskBack(
	turnId: string,
	taskId: string | null,
	now: Date,
): Promise<boolean> {
	if (taskId === null) return false;
	const [card] = await db
		.select({ id: chatsMessages.id })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.turnId, turnId),
				eq(chatsMessages.taskId, taskId),
				like(chatsMessages.clientId, taskChangeClientId("todo", "%")),
			),
		)
		.limit(1);
	if (!card) return false;
	const [found] = await chatTasksByIds([taskId]);
	return waitsToBeDone(found, now);
}

/** Whether a thread's turn that ends now needs a person. Read before the turn's event is settled. */
export async function askedOfPerson(
	turn: TurnRow,
	now: Date,
): Promise<Asks | null> {
	if (turn.threadId === null || turn.parentTurnId || turn.superseded)
		return null;
	const [[question], [told], [thread]] = await Promise.all([
		db
			.select({ id: chatsQuestions.id })
			.from(chatsQuestions)
			.where(
				and(
					eq(chatsQuestions.turnId, turn.id),
					eq(chatsQuestions.turnWaiting, false),
					unanswered,
				),
			)
			.limit(1),
		toldEvents(db, [turn.id]),
		db
			.select({
				taskId: chatsThreads.taskId,
				automationId: chatsThreads.automationId,
				automationRunId: chatsThreads.automationRunId,
			})
			.from(chatsThreads)
			.where(eq(chatsThreads.id, turn.threadId)),
	]);
	if (told) return "told";
	if (question) return "asked";
	if (!thread) return null;
	if (turn.error)
		return thread.taskId || thread.automationId || thread.automationRunId
			? "failed"
			: null;
	return (await putTaskBack(turn.id, thread.taskId, now)) ? "blocked" : null;
}

/** The events that these turns, or turns that joined them, reported as told. */
function toldEvents(tx: Reader, turnIds: string[]) {
	return tx
		.select({
			turnId: chatsTurns.id,
			joinedTurnId: chatsTurns.joinedTurnId,
			text: chatsMessages.text,
			note: chatsMessages.eventNote,
		})
		.from(chatsTurns)
		.innerJoin(
			chatsMessages,
			eq(chatsMessages.automationRunId, chatsTurns.automationRunId),
		)
		.where(
			and(
				or(
					inArray(chatsTurns.id, turnIds),
					inArray(chatsTurns.joinedTurnId, turnIds),
				),
				eq(chatsMessages.eventStatus, "told"),
			),
		);
}

const isAttentionTurn = (
	turn: Pick<TurnRow, "startedBy" | "threadId" | "prompt">,
) =>
	turn.startedBy === "notice" &&
	turn.threadId === null &&
	turn.prompt?.startsWith(MARK) === true;

function entriesOf(prompt: string) {
	return prompt
		.slice(MARK.length)
		.split(",")
		.map((entry) => ({
			turnId: entry.slice(0, ID_CHARS),
			asks: entry.slice(ID_CHARS + 1) as Asks,
		}));
}

/**
 * A thread's turn ended and needs a person: the Dev says so in the main
 * conversation, in a turn of its own. While that turn is queued, later
 * endings join it, under the Dev's row lock, as claims are. A turn is told of once.
 */
export async function tellMainChat(
	deps: TurnDeps,
	turn: TurnRow,
	asks: Asks,
): Promise<void> {
	const runtime = await runtimeForTurn(deps, turn.agentId);
	const entry = `${turn.id}:${asks}`;
	const made = await dbWs.transaction(async (tx) => {
		await tx
			.select({ id: chatsAgents.id })
			.from(chatsAgents)
			.where(eq(chatsAgents.id, turn.agentId))
			.for("update");
		const before = await tx
			.select({
				id: chatsTurns.id,
				status: chatsTurns.status,
				superseded: chatsTurns.superseded,
				prompt: chatsTurns.prompt,
			})
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.agentId, turn.agentId),
					inPlace(chatsTurns, mainOf(turn)),
					or(
						eq(chatsTurns.status, "queued"),
						gt(chatsTurns.createdAt, turn.createdAt),
					),
					eq(chatsTurns.startedBy, "notice"),
					like(chatsTurns.prompt, `${MARK}%`),
				),
			);
		if (before.some(({ prompt }) => prompt?.includes(turn.id))) return null;
		const queued = before.find(
			({ status, superseded }) => status === "queued" && !superseded,
		);
		if (queued) {
			await tx
				.update(chatsTurns)
				.set({ prompt: `${queued.prompt},${entry}` })
				.where(eq(chatsTurns.id, queued.id));
			return null;
		}
		const [added] = await tx
			.insert(chatsTurns)
			.values({
				runtime,
				agentId: turn.agentId,
				groupId: turn.groupId,
				userId: turn.userId,
				prompt: `${MARK}${entry}`,
				startedBy: "notice",
			})
			.returning({ id: chatsTurns.id });
		return added ?? null;
	});
	if (made) await startRun(deps, made.id);
}

/** What still waits for a person in the threads of these turns, by thread. */
async function openNeeds(tx: Reader, prompt: string, now: Date) {
	const entries = entriesOf(prompt);
	const ids = entries.map(({ turnId }) => turnId);
	const [turns, questions, events] = await Promise.all([
		tx
			.select({
				id: chatsTurns.id,
				endedAt: chatsTurns.endedAt,
				userId: chatsTurns.userId,
				taskId: chatsTurns.taskId,
				answer: chatsTurns.answer,
				error: chatsTurns.error,
				threadTaskId: chatsThreads.taskId,
				threadId: chatsThreads.id,
				groupId: chatsThreads.groupId,
				title: chatsThreads.title,
				taskTitle: tasks.title,
			})
			.from(chatsTurns)
			.innerJoin(chatsThreads, eq(chatsThreads.id, chatsTurns.threadId))
			.leftJoin(tasks, eq(tasks.id, chatsThreads.taskId))
			.where(and(inArray(chatsTurns.id, ids), taskNotDeleted()))
			.orderBy(asc(chatsTurns.endedAt)),
		tx
			.select({
				turnId: chatsQuestions.turnId,
				title: chatsQuestions.title,
				status: chatsQuestions.status,
				answer: chatsQuestions.answer,
				options: chatsQuestions.options,
				parts: chatsQuestions.parts,
				person: users,
			})
			.from(chatsQuestions)
			.leftJoin(users, eq(users.id, chatsQuestions.forUserId))
			.where(inArray(chatsQuestions.turnId, ids)),
		toldEvents(tx, ids),
	]);
	const threadIds = [...new Set(turns.map((turn) => turn.threadId))];
	const taskIds = turns.flatMap(({ threadTaskId }) => threadTaskId ?? []);
	const tasksById = new Map(
		(await chatTasksByIds([...new Set(taskIds)])).map((found) => [
			found.task.id,
			found,
		]),
	);
	const reads = threadIds.length
		? await tx
				.select()
				.from(chatsThreadReads)
				.where(inArray(chatsThreadReads.threadId, threadIds))
		: [];
	const said = threadIds.length
		? await tx
				.select({
					threadId: chatsMessages.threadId,
					at: max(chatsMessages.createdAt),
				})
				.from(chatsMessages)
				.where(
					and(
						inArray(chatsMessages.threadId, threadIds),
						isNotNull(chatsMessages.authorId),
					),
				)
				.groupBy(chatsMessages.threadId)
		: [];
	const threads = new Map<
		string,
		{ thread: (typeof turns)[number]; lines: string[] }
	>();
	const add = (thread: (typeof turns)[number], line: string) => {
		const known = threads.get(thread.threadId) ?? { thread, lines: [] };
		known.lines.push(line);
		threads.set(thread.threadId, known);
	};
	/** Whether somebody wrote there since the turn ended, or the person it was for read it. */
	const seenSince = (turn: (typeof turns)[number]) => {
		const { threadId, endedAt, userId } = turn;
		if (!endedAt) return false;
		const wrote = said.find((row) => row.threadId === threadId)?.at;
		return (
			(wrote != null && wrote > endedAt) ||
			reads.some(
				(read) =>
					read.threadId === threadId &&
					(userId === null || read.userId === userId) &&
					read.lastReadAt > endedAt,
			)
		);
	};
	for (const turn of turns) {
		const asked = questions.filter((question) => question.turnId === turn.id);
		for (const { status, answer, title, options, parts, person } of asked) {
			if (answer !== null || (status !== "open" && status !== "expired"))
				continue;
			const choices = [options, ...parts.map((part) => part.options)]
				.filter((list) => list.length > 0)
				.map((list) => list.map(({ label }) => label).join(" | "));
			add(
				turn,
				`asks ${person ? toUser(person).displayName : "anyone here"}: ${oneLine(title)}${choices.length ? ` (${oneLine(choices.join("; "))})` : ""}`,
			);
		}
		const asks = entries.find(({ turnId }) => turnId === turn.id)?.asks;
		if (asks === "told" ? asked.length > 0 : asks === "asked") continue;
		if (seenSince(turn)) continue;
		if (
			(asks === "blocked" || turn.taskId) &&
			!waitsToBeDone(tasksById.get(turn.threadTaskId ?? ""), now)
		)
			continue;
		if (asks === "failed")
			add(
				turn,
				`stopped with an error and does not try again by itself: ${oneLine(turn.error ?? "")}`,
			);
		if (asks === "blocked")
			add(
				turn,
				`could not be finished and is back in to do${turn.answer ? `: ${oneLine(turn.answer)}` : ""}`,
			);
		if (asks !== "told") continue;
		for (const event of events)
			if (event.turnId === turn.id || event.joinedTurnId === turn.id)
				add(turn, oneLine(event.note ?? event.text));
	}
	return [...threads.values()];
}

/**
 * For a claim of a turn that tells the main chat: `joining` while more
 * endings may join it, `nothing` when nothing waits for a person any more.
 * Null when it may run, and for every other turn.
 */
export async function waitsForThreads(
	tx: Reader,
	turn: TurnRow,
	now: Date,
): Promise<"joining" | "nothing" | null> {
	if (!turn.prompt || !isAttentionTurn(turn)) return null;
	if (now.getTime() - turn.createdAt.getTime() < JOIN_MS) return "joining";
	return (await openNeeds(tx, turn.prompt, now)).length > 0 ? null : "nothing";
}

/** The input of a turn that tells the main chat what waits for a person; null for every other turn. */
export async function attentionTurnText(
	turn: TurnRow,
	now: Date,
): Promise<string | null> {
	if (!turn.prompt || !isAttentionTurn(turn)) return null;
	const header = turnHeader("Threads that need a person", [
		["Time", formatTime(now)],
	]);
	const needs = await openNeeds(db, turn.prompt, now);
	if (needs.length === 0)
		return `${header}\n\nPeople answered in the threads just now, so nothing waits any more. Don't reply.`;
	const names = await mentionNames(needs.flatMap(({ lines }) => lines));
	const list = needs.map(
		({ thread, lines }) =>
			`- ${threadLinkText({ id: thread.threadId, groupId: thread.groupId }, thread.title ?? thread.taskTitle ?? "Thread")}: ${renderMentions(lines.join("; "), (ref) => names.get(ref.id) ?? "someone")}`,
	);
	return `${header}\n${REPLY_HINT}\n\nYour work in these threads waits for a person (a system notice, not a message from anyone in the chat). Tell the chat in one \`reply\` for all of them: a line for each with its link exactly as it is here, what is needed, and who it is for. They can answer in the thread or here. Don't answer for them.\n${list.join("\n")}`;
}
