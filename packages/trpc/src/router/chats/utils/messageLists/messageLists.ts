import type { ApiMessage } from "@superset/chats-sync";
import { db } from "@superset/db/client";
import { chatsMessages, chatsQuestions } from "@superset/db/schema";
import {
	and,
	asc,
	desc,
	getTableColumns,
	inArray,
	isNull,
	lte,
	sql,
} from "drizzle-orm";
import { chatTasksByIds, taskView } from "../../tasks/task-store";
import { inPlace, type Place } from "../../threads/place";
import { replyQuotes, sharedFiles, toMessage } from "../../views";

/** The tasks the messages carry as cards. */
export async function cardTasks(messages: ApiMessage[]) {
	const ids = [...new Set(messages.flatMap((message) => message.taskId ?? []))];
	return (await chatTasksByIds(ids)).map(taskView);
}

async function withCards(rows: (typeof chatsMessages.$inferSelect)[]) {
	const questionIds = rows.flatMap((row) =>
		row.questionId ? [row.questionId] : [],
	);
	const [questions, quotes, fileById] = await Promise.all([
		questionIds.length
			? db
					.select()
					.from(chatsQuestions)
					.where(inArray(chatsQuestions.id, questionIds))
			: [],
		replyQuotes(rows.map((row) => row.replyToId)),
		sharedFiles(rows),
	]);
	const questionById = new Map(questions.map((q) => [q.id, q]));
	return rows.map((row) =>
		toMessage(
			row,
			row.questionId ? questionById.get(row.questionId) : null,
			quotes.get(row.replyToId ?? ""),
			fileById.get(row.fileId ?? ""),
		),
	);
}

/** Each group's newest `limit` messages of its main conversation, oldest first, and which groups have more before them. */
export async function latestMessages(groupIds: string[], limit: number) {
	if (groupIds.length === 0) {
		return { messages: [] as ApiMessage[], withOlder: new Set<string>() };
	}
	const ranked = db
		.select({
			...getTableColumns(chatsMessages),
			rank: sql<number>`row_number() over (partition by ${chatsMessages.groupId} order by ${chatsMessages.createdAt} desc, ${chatsMessages.id} desc)`.as(
				"rank",
			),
		})
		.from(chatsMessages)
		.where(
			and(
				inArray(chatsMessages.groupId, groupIds),
				isNull(chatsMessages.threadId),
			),
		)
		.as("ranked");
	const rows = await db
		.select()
		.from(ranked)
		.where(lte(ranked.rank, limit + 1))
		.orderBy(asc(ranked.createdAt), asc(ranked.id));
	const withOlder = new Set(
		rows.filter((row) => Number(row.rank) > limit).map((row) => row.groupId),
	);
	const kept = rows
		.filter((row) => Number(row.rank) <= limit)
		.map(({ rank: _rank, ...row }) => row);
	return { messages: await withCards(kept), withOlder };
}

/** Up to `limit` messages of a place from before `beforeId`, oldest first, and whether there are more before them. */
export async function olderMessages(
	place: Place,
	options: { beforeId?: string; limit: number },
): Promise<{ messages: ApiMessage[]; hasOlder: boolean }> {
	const before = options.beforeId
		? sql`(${chatsMessages.createdAt}, ${chatsMessages.id}) < (select c.created_at, c.id from ${chatsMessages} c where c.id = ${options.beforeId} and c.group_id = ${place.groupId})`
		: undefined;
	const rows = await db
		.select()
		.from(chatsMessages)
		.where(and(inPlace(chatsMessages, place), before))
		.orderBy(desc(chatsMessages.createdAt), desc(chatsMessages.id))
		.limit(options.limit + 1);
	return {
		messages: await withCards(rows.slice(0, options.limit).reverse()),
		hasOlder: rows.length > options.limit,
	};
}
