import { parseMentionTokens, renderMentions } from "@superset/chats-core";
import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsMessages,
	users,
} from "@superset/db/schema";
import type { ChatSearch } from "@superset/dev-runtime/chatTools";
import {
	and,
	asc,
	between,
	desc,
	eq,
	inArray,
	type SQL,
	sql,
} from "drizzle-orm";
import { z } from "zod";
import { inPlace, type Place } from "../../threads/place";
import { sharedFiles, toUser } from "../../views";
import { BoxRequestError } from "../box-auth";
import { textWithFile } from "../dev-files";
import { messageIdRange } from "../message-id-range";
import { prefixQuery, searchTerms } from "./utils/search-terms";
import { snippet } from "./utils/snippet";

export const SEARCH_LIMIT = 10;
export const AROUND_MAX = 20;
const AROUND_DEFAULT = 5;
const LINE_MAX = 2_000;
const MIN_SUBSTRING = 3;

/** The Dev and the chat its turn runs in. */
export interface SearchingDev {
	agentId: string;
	groupId: string;
}

export interface ChatSearchHit {
	chat: string;
	chatId: string;
	messageId: string;
	author: string;
	at: string;
	snippet: string;
}

export interface ChatLine {
	id: string;
	author: string;
	text: string;
	at: string;
}

const NOT_HERE = () =>
	new BoxRequestError(
		404,
		"not_found",
		"No such message in the chats you can search here",
	);

/**
 * The chats whose messages everyone in the Dev's chat may read: in its owner's 1:1 (the owner is its only person),
 * every chat the Dev is in that the owner is in too; anywhere else, that chat only.
 */
export async function searchScope(dev: SearchingDev): Promise<string[]> {
	const [here] = await db
		.select({
			kind: chatsGroups.kind,
			ownerUserId: chatsAgents.ownerUserId,
			organizationId: chatsAgents.organizationId,
		})
		.from(chatsGroups)
		.innerJoin(chatsAgents, eq(chatsAgents.id, dev.agentId))
		.where(eq(chatsGroups.id, dev.groupId));
	if (!here) return [];
	const owner = here.ownerUserId;
	if (here.kind !== "direct" || !owner) return [dev.groupId];
	const people = await db
		.select({ userId: chatsGroupMembers.userId })
		.from(chatsGroupMembers)
		.where(eq(chatsGroupMembers.groupId, dev.groupId));
	if (people.length !== 1 || people[0]?.userId !== owner) return [dev.groupId];
	const shared = await db
		.select({ groupId: chatsGroupAgents.groupId })
		.from(chatsGroupAgents)
		.innerJoin(chatsGroups, eq(chatsGroups.id, chatsGroupAgents.groupId))
		.innerJoin(
			chatsGroupMembers,
			and(
				eq(chatsGroupMembers.groupId, chatsGroupAgents.groupId),
				eq(chatsGroupMembers.userId, owner),
			),
		)
		.where(
			and(
				eq(chatsGroupAgents.agentId, dev.agentId),
				eq(chatsGroups.organizationId, here.organizationId),
			),
		);
	return [...new Set([dev.groupId, ...shared.map((row) => row.groupId)])];
}

const cursorSchema = z.object({
	mode: z.enum(["words", "text"]),
	score: z.number().int().min(0),
	id: z.string().uuid(),
});
type Cursor = z.infer<typeof cursorSchema>;

const encodeCursor = (cursor: Cursor) =>
	Buffer.from(JSON.stringify(cursor)).toString("base64url");

function decodeCursor(text: string): Cursor {
	try {
		return cursorSchema.parse(
			JSON.parse(Buffer.from(text, "base64url").toString()),
		);
	} catch {
		throw new BoxRequestError(
			400,
			"invalid",
			"That cursor isn't from a chat search",
		);
	}
}

const searchable = sql`to_tsvector('simple', ${chatsMessages.text})`;

/** Every message older in the order than `id`, which it finds by its id so the time keeps its full precision. */
const olderThan = (id: string) =>
	sql`(${chatsMessages.createdAt}, ${chatsMessages.id}) < (select c.created_at, c.id from ${chatsMessages} c where c.id = ${id})`;

const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

async function matching(
	groups: string[],
	terms: ReturnType<typeof searchTerms>,
	mode: Cursor["mode"],
	limit: number,
	before: Cursor | null,
) {
	const columns = {
		id: chatsMessages.id,
		groupId: chatsMessages.groupId,
		text: chatsMessages.text,
		createdAt: chatsMessages.createdAt,
		authorId: chatsMessages.authorId,
		authorAgentId: chatsMessages.authorAgentId,
	};
	if (mode === "text") {
		const rows = await db
			.select(columns)
			.from(chatsMessages)
			.where(
				and(
					inArray(chatsMessages.groupId, groups),
					sql`${chatsMessages.text} ilike ${`%${escapeLike(terms.text)}%`}`,
					before ? olderThan(before.id) : undefined,
				),
			)
			.orderBy(desc(chatsMessages.createdAt), desc(chatsMessages.id))
			.limit(limit + 1);
		return rows.map((row) => ({ ...row, score: 0 }));
	}
	const queries = terms.words.map(
		(parts) => sql`to_tsquery('simple', ${prefixQuery(parts)})`,
	);
	const score = sql<number>`(${sql.join(
		queries.map((query) => sql`(${searchable} @@ ${query})::int`),
		sql` + `,
	)})`;
	const found = db
		.select({ ...columns, score: score.as("score") })
		.from(chatsMessages)
		.where(
			and(
				inArray(chatsMessages.groupId, groups),
				sql`${searchable} @@ (${sql.join(queries, sql` || `)})`,
			),
		)
		.as("found");
	const rows = await db
		.select()
		.from(found)
		.where(
			before
				? sql`(${found.score}, ${found.createdAt}, ${found.id}) < (${before.score}::int, (select c.created_at from ${chatsMessages} c where c.id = ${before.id}), ${before.id}::uuid)`
				: undefined,
		)
		.orderBy(desc(found.score), desc(found.createdAt), desc(found.id))
		.limit(limit + 1);
	return rows.map((row) => ({ ...row, score: Number(row.score) }));
}

type MessageRow = {
	id: string;
	groupId: string;
	text: string;
	createdAt: Date;
	authorId: string | null;
	authorAgentId: string | null;
};

/** The names of the authors, the people and Devs the texts mention, and the chats. */
async function namesFor(rows: MessageRow[]) {
	const mentioned = rows.flatMap((row) => parseMentionTokens(row.text));
	const userIds = [
		...rows.flatMap((row) => (row.authorId ? [row.authorId] : [])),
		...mentioned.flatMap((ref) => (ref.kind === "user" ? [ref.id] : [])),
	];
	const agentIds = [
		...rows.flatMap((row) => (row.authorAgentId ? [row.authorAgentId] : [])),
		...mentioned.flatMap((ref) => (ref.kind === "dev" ? [ref.id] : [])),
	];
	const groupIds = [...new Set(rows.map((row) => row.groupId))];
	const [people, devs, groups, directPeople] = await Promise.all([
		userIds.length
			? db.select().from(users).where(inArray(users.id, userIds))
			: [],
		agentIds.length
			? db
					.select({ id: chatsAgents.id, name: chatsAgents.name })
					.from(chatsAgents)
					.where(inArray(chatsAgents.id, agentIds))
			: [],
		groupIds.length
			? db
					.select({
						id: chatsGroups.id,
						kind: chatsGroups.kind,
						title: chatsGroups.title,
					})
					.from(chatsGroups)
					.where(inArray(chatsGroups.id, groupIds))
			: [],
		groupIds.length
			? db
					.select({ groupId: chatsGroupMembers.groupId, user: users })
					.from(chatsGroupMembers)
					.innerJoin(chatsGroups, eq(chatsGroups.id, chatsGroupMembers.groupId))
					.innerJoin(users, eq(users.id, chatsGroupMembers.userId))
					.where(
						and(
							inArray(chatsGroupMembers.groupId, groupIds),
							eq(chatsGroups.kind, "direct"),
						),
					)
			: [],
	]);
	const names = new Map<string, string>([
		...people.map((user) => [user.id, toUser(user).displayName] as const),
		...devs.map((dev) => [dev.id, dev.name] as const),
	]);
	const chats = new Map(
		groups.map((group) => {
			const members = directPeople
				.filter((row) => row.groupId === group.id)
				.map((row) => toUser(row.user).displayName);
			return [
				group.id,
				group.kind === "direct" && members.length
					? `1:1 with ${members.join(", ")}`
					: group.title,
			] as const;
		}),
	);
	return {
		author: (row: MessageRow) =>
			names.get(row.authorAgentId ?? row.authorId ?? "") ??
			(row.authorAgentId || row.authorId ? "someone" : "note"),
		text: (row: MessageRow) =>
			renderMentions(row.text, (ref) => names.get(ref.id) ?? "someone"),
		chat: (groupId: string) => chats.get(groupId) ?? "a chat",
	};
}

/**
 * The Dev's past chat messages that match `query`, at most `limit`: those with more of its words first, then the
 * newest. A word matches as the start of a word. When no message matches that way, the query is looked for as
 * plain text. `next` pages on to the hits after these.
 */
export async function searchChats(
	dev: SearchingDev,
	input: { query: string; limit?: number; before?: string },
): Promise<{ hits: ChatSearchHit[]; next: string | null }> {
	const limit = Math.min(
		Math.max(input.limit ?? SEARCH_LIMIT, 1),
		SEARCH_LIMIT,
	);
	const terms = searchTerms(input.query);
	const before = input.before ? decodeCursor(input.before) : null;
	const groups = await searchScope(dev);
	const substring = terms.text.length >= MIN_SUBSTRING;
	if (groups.length === 0 || (!terms.words.length && !substring))
		return { hits: [], next: null };
	let mode: Cursor["mode"] =
		before?.mode ?? (terms.words.length ? "words" : "text");
	if (mode === "words" && !terms.words.length) return { hits: [], next: null };
	let rows = await matching(groups, terms, mode, limit, before);
	if (!before && mode === "words" && rows.length === 0 && substring) {
		mode = "text";
		rows = await matching(groups, terms, mode, limit, null);
	}
	const page = rows.slice(0, limit);
	const last = page.at(-1);
	const named = await namesFor(page);
	const needles = mode === "text" ? [terms.text] : terms.words.flat();
	return {
		hits: page.map((row) => ({
			chat: named.chat(row.groupId),
			chatId: row.groupId,
			messageId: row.id,
			author: named.author(row),
			at: row.createdAt.toISOString(),
			snippet: snippet(named.text(row), needles),
		})),
		next:
			rows.length > limit && last
				? encodeCursor({ mode, score: last.score, id: last.id })
				: null,
	};
}

const SHORT_ID = /^[0-9a-f]{8,35}$/;

/** The message a full id or an id's start (`#1a2b3c4d`, as chats show it) names in the Dev's scope. */
async function messageInScope(groups: string[], given: string) {
	const id = given.trim().replace(/^#/, "").toLowerCase();
	const full = z.string().uuid().safeParse(id).success;
	const range = full || SHORT_ID.test(id) ? messageIdRange(id) : null;
	if (!range) throw NOT_HERE();
	const found = await db
		.select({
			id: chatsMessages.id,
			groupId: chatsMessages.groupId,
			threadId: chatsMessages.threadId,
		})
		.from(chatsMessages)
		.where(
			and(
				inArray(chatsMessages.groupId, groups),
				between(chatsMessages.id, ...range),
			),
		)
		.limit(2);
	const [message] = found;
	if (!message) throw NOT_HERE();
	if (found.length > 1)
		throw new BoxRequestError(
			409,
			"ambiguous",
			"Several messages start with that id: give more of it",
		);
	return message;
}

function aroundRows(place: Place, id: string, count: number, older: boolean) {
	if (count === 0) return Promise.resolve([]);
	const anchor = sql`(select c.created_at, c.id from ${chatsMessages} c where c.id = ${id})`;
	const order = older
		? [desc(chatsMessages.createdAt), desc(chatsMessages.id)]
		: [asc(chatsMessages.createdAt), asc(chatsMessages.id)];
	const side: SQL = older
		? sql`(${chatsMessages.createdAt}, ${chatsMessages.id}) < ${anchor}`
		: sql`(${chatsMessages.createdAt}, ${chatsMessages.id}) > ${anchor}`;
	return db
		.select()
		.from(chatsMessages)
		.where(and(inPlace(chatsMessages, place), side))
		.orderBy(...order)
		.limit(count);
}

const clampAround = (count: number | undefined) =>
	Math.min(Math.max(Math.trunc(count ?? AROUND_DEFAULT), 0), AROUND_MAX);

/** The messages just before and after one in the Dev's scope, oldest first, with it among them. */
export async function readChatAround(
	dev: SearchingDev,
	input: { messageId: string; before?: number; after?: number },
): Promise<{ chat: string; chatId: string; messages: ChatLine[] }> {
	const groups = await searchScope(dev);
	const target = await messageInScope(groups, input.messageId);
	const [older, [self], newer] = await Promise.all([
		aroundRows(target, target.id, clampAround(input.before), true),
		db.select().from(chatsMessages).where(eq(chatsMessages.id, target.id)),
		aroundRows(target, target.id, clampAround(input.after), false),
	]);
	if (!self) throw NOT_HERE();
	const rows = [...older.reverse(), self, ...newer];
	const [named, files] = await Promise.all([namesFor(rows), sharedFiles(rows)]);
	return {
		chat: named.chat(target.groupId),
		chatId: target.groupId,
		messages: rows.map((row) => {
			const text = textWithFile(named.text(row), files.get(row.fileId ?? ""));
			return {
				id: row.id,
				author: named.author(row),
				text: text.length > LINE_MAX ? `${text.slice(0, LINE_MAX)}…` : text,
				at: row.createdAt.toISOString(),
			};
		}),
	};
}

/** The chat search tools of a function turn's step, as the Dev in its turn's chat. */
export const stepChatSearch = (dev: SearchingDev): ChatSearch => ({
	search: (query, options) => searchChats(dev, { query, ...options }),
	around: (messageId, options) =>
		readChatAround(dev, { messageId, ...options }),
});
