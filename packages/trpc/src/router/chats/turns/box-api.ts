import * as Sentry from "@sentry/core";
import { ownedByGroup } from "@superset/chats-core";
import { db } from "@superset/db/client";
import { chatsAgents, chatsModelUsage, chatsTurns } from "@superset/db/schema";
import {
	type ReportedUsage,
	toUsage,
	usageFromStream,
} from "@superset/dev-runtime/model/usage";
import { waitUntil } from "@vercel/functions";
import { and, eq, gte, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import {
	addTrigger,
	listEvents,
	listTriggers,
	removeTrigger,
	showEvent,
	switchTrigger,
	triggerApps,
	updateTrigger,
} from "../devAutomations/ownTriggers";
import { lentPlugins, PARADEV_APP } from "../lentPlugins/lentPlugins";
import {
	chatTaskDetail,
	commentOnChatTask,
	createChatTask,
	deleteChatTask,
	devActor,
	startChatTask,
	TaskError,
	updateChatTask,
} from "../tasks/chat-tasks";
import {
	cliFields,
	cliTaskInput,
	cliTaskPatch,
	cliTaskQuery,
	cliTasks,
	listCliTasks,
} from "../tasks/cli-tasks";
import {
	listThreads,
	readThread,
	sendToThread,
	startThread,
	stopThread,
} from "../threads/control";
import {
	type BoxClaims,
	BoxRequestError,
	boxAgent,
	refuseHelperChange,
	requestTurn,
} from "./box-auth";
import type { BoxKeys } from "./box-tokens";
import {
	AROUND_MAX,
	readChatAround,
	SEARCH_LIMIT,
	searchChats,
} from "./chat-search";
import {
	chatFileContent,
	chatFiles,
	DEV_FILE_MAX_BYTES,
	shareDevFile,
} from "./dev-files";
import {
	AskError,
	askDev,
	chatForDev,
	enqueueNoticeTurn,
	postDevMessage,
	postDevNote,
	settleTurn,
	type TurnDeps,
} from "./engine";
import { type JobEvent, jobEvent } from "./job-events";
import {
	askQuestion,
	askSchema,
	cancelQuestion,
	MAX_WAIT_S,
	QuestionError,
	releaseQuestion,
	waitForAnswer,
} from "./questions";

const GATEWAY_URL = "https://ai-gateway.vercel.sh";
/** Request headers the Anthropic Messages API understands. Credentials are replaced, not forwarded. */
const FORWARDED_HEADERS = [
	"content-type",
	"accept",
	"anthropic-version",
	"anthropic-beta",
];
const TEXT_MAX = 100_000;

export interface BoxApiDeps {
	keys: BoxKeys;
	turns: TurnDeps;
	/** The AI Gateway key. Without it the model route answers 503. */
	gatewayKey?: string;
	fetch?: typeof fetch;
	/** The most model tokens one person's Devs spend in a UTC day; `DAILY_TOKEN_LIMIT` unless a test lowers it. */
	dailyTokenLimit?: number;
	now?: () => Date;
	resumeJob?: (token: string, event: JobEvent) => Promise<void>;
}

/** Input and output together. A long working day of one person's Devs stays well under it. */
export const DAILY_TOKEN_LIMIT = 20_000_000;

const json = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const settlement = z.object({
	stopReason: z.string().max(100),
	answer: z.string().max(1_000_000).optional(),
	error: z.string().max(10_000).optional(),
	trace: z
		.object({
			model: z.string().max(200).nullable(),
			updates: z.array(z.record(z.string(), z.unknown())).max(5_000),
			truncated: z.boolean().optional(),
		})
		.optional(),
});

export const devText = z.object({
	text: z
		.string()
		.max(TEXT_MAX)
		.transform((text) => text.replace(/[​-‍⁠﻿]/g, "").trim())
		.pipe(z.string().min(1, "The message has nothing visible in it")),
});

const boxMessage = devText.extend({ replyTo: z.string().max(64).optional() });

function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

const ofDev = (claims: Pick<BoxClaims, "agentId">, column: SQL) =>
	sql`(select ${column} from ${chatsAgents} where ${chatsAgents.id} = ${claims.agentId})`;

/** A personal or custom Dev's owner is charged; a group's Dev charges whoever started the turn. */
const payerId = (claims: Pick<BoxClaims, "agentId" | "userId">) =>
	ofDev(
		claims,
		sql`coalesce(${chatsAgents.ownerUserId}, ${claims.userId}::uuid)`,
	);

/** The usage charged to this turn's payer; with no payer, the Dev's usage that nobody was charged for. */
const chargedTo = (claims: Pick<BoxClaims, "agentId" | "userId">) =>
	sql`(${chatsModelUsage.userId} = ${payerId(claims)} or (${payerId(claims)} is null and ${chatsModelUsage.userId} is null and ${chatsModelUsage.agentId} = ${claims.agentId}))`;

export async function recordUsage(
	claims: Pick<BoxClaims, "agentId" | "userId">,
	model: string,
	usage: ReturnType<typeof toUsage>,
) {
	await db.insert(chatsModelUsage).values({
		organizationId: ofDev(claims, sql`${chatsAgents.organizationId}`),
		userId: payerId(claims),
		agentId: claims.agentId,
		model,
		...usage,
	});
}

/** `spentToday` as a value to select beside others. */
export function spentTodaySql(
	claims: Pick<BoxClaims, "agentId" | "userId">,
	now: Date,
): SQL<string> {
	const dayStart = new Date(now);
	dayStart.setUTCHours(0, 0, 0, 0);
	return sql<string>`(select coalesce(sum(${chatsModelUsage.inputTokens} + ${chatsModelUsage.outputTokens}), 0) from ${chatsModelUsage} where ${chargedTo(claims)} and ${chatsModelUsage.createdAt} >= ${dayStart})`;
}

/** The model tokens the person charged for this turn spent since 00:00 UTC. */
export async function spentToday(
	claims: Pick<BoxClaims, "agentId" | "userId">,
	now: Date = new Date(),
): Promise<number> {
	const dayStart = new Date(now);
	dayStart.setUTCHours(0, 0, 0, 0);
	const [spent] = await db
		.select({
			tokens: sql<string>`coalesce(sum(${chatsModelUsage.inputTokens} + ${chatsModelUsage.outputTokens}), 0)`,
		})
		.from(chatsModelUsage)
		.where(and(chargedTo(claims), gte(chatsModelUsage.createdAt, dayStart)));
	return Number(spent?.tokens ?? 0);
}

/** Whether the person charged for this turn has spent the day's tokens. */
async function overDailyLimit(deps: BoxApiDeps, claims: BoxClaims) {
	return (
		(await spentToday(claims, deps.now?.())) >=
		(deps.dailyTokenLimit ?? DAILY_TOKEN_LIMIT)
	);
}

const metered = (work: Promise<unknown>) =>
	waitUntil(
		work.catch((error: unknown) => {
			console.error("[chats] model usage was not recorded:", error);
			Sentry.captureException(error, { tags: { job: "record-model-usage" } });
		}),
	);

/**
 * The only way a box reaches a model: authenticated as the Dev's running
 * turn, forwarded with the server's key, streamed back as it is, and metered.
 */
async function model(deps: BoxApiDeps, request: Request, path: string) {
	let claims: BoxClaims;
	try {
		claims = await requestTurn(deps.keys, request.headers, {
			background: true,
		});
	} catch (error) {
		if (!(error instanceof BoxRequestError)) throw error;
		return json(error.status, {
			type: "error",
			error: {
				type:
					error.status === 401 ? "authentication_error" : "permission_error",
				message: error.message,
			},
		});
	}
	if (!deps.gatewayKey) {
		return json(503, {
			type: "error",
			error: { type: "api_error", message: "No model key is configured" },
		});
	}
	if (path !== "/v1/messages") {
		return json(404, {
			type: "error",
			error: { type: "not_found_error", message: "Unknown model route" },
		});
	}
	if (await overDailyLimit(deps, claims)) {
		return json(402, {
			type: "error",
			error: {
				type: "billing_error",
				message:
					"Today's usage limit for Devs is reached. It resets at 00:00 UTC.",
			},
		});
	}
	const body = await request.text();
	const headers = new Headers({ "x-api-key": deps.gatewayKey });
	for (const name of FORWARDED_HEADERS) {
		const value = request.headers.get(name);
		if (value) headers.set(name, value);
	}
	const upstream = await (deps.fetch ?? fetch)(
		`${GATEWAY_URL}${path}${new URL(request.url).search}`,
		{ method: "POST", headers, body },
	);
	const named = (parsed(body) as { model?: string } | null)?.model ?? "unknown";
	const responseHeaders = new Headers({
		"content-type": upstream.headers.get("content-type") ?? "application/json",
	});
	if (!upstream.ok || !upstream.body) {
		return new Response(upstream.body, {
			status: upstream.status,
			headers: responseHeaders,
		});
	}
	if (responseHeaders.get("content-type")?.includes("text/event-stream")) {
		const [toClient, toMeter] = upstream.body.tee();
		metered(
			usageFromStream(toMeter).then((usage) =>
				recordUsage(claims, named, usage),
			),
		);
		return new Response(toClient, {
			status: upstream.status,
			headers: responseHeaders,
		});
	}
	const text = await upstream.text();
	const reported = (parsed(text) as { usage?: ReportedUsage } | null)?.usage;
	metered(recordUsage(claims, named, toUsage(reported)));
	return new Response(text, {
		status: upstream.status,
		headers: responseHeaders,
	});
}

async function settled(deps: BoxApiDeps, request: Request, turnId: string) {
	const { agentId, groupId } = await boxAgent(deps.keys, request.headers);
	const id = z.string().uuid().safeParse(turnId);
	const [turn] = id.success
		? await db
				.select({ groupId: chatsTurns.groupId })
				.from(chatsTurns)
				.where(
					and(
						eq(chatsTurns.id, id.data),
						eq(chatsTurns.agentId, agentId),
						eq(chatsTurns.runtime, "box"),
					),
				)
		: [];
	if (!id.success || turn?.groupId !== groupId) {
		throw new BoxRequestError(
			403,
			"forbidden",
			"That isn't this Dev's turn in this chat",
		);
	}
	const result = settlement.parse(await request.json());
	await settleTurn(deps.turns, { turnId: id.data, agentId }, result);
	return new Response(null, { status: 204 });
}

async function message(deps: BoxApiDeps, request: Request, endsTurn: boolean) {
	const claims = await requestTurn(deps.keys, request.headers);
	const { text, replyTo } = boxMessage.parse(await request.json());
	const posted = await postDevMessage(claims, { text, endsTurn, replyTo });
	if (posted === "task") {
		throw new BoxRequestError(
			409,
			"task_turn",
			"This is a task turn: your final message is your note on the task. To tell the chat something, use send_update.",
		);
	}
	if (!posted) {
		throw new BoxRequestError(
			409,
			"not_a_reply",
			"This turn was replaced by a newer message",
		);
	}
	return json(201, { sent: true });
}

const question = z.object({
	dev: z.string().trim().min(1).max(200),
	question: z.string().trim().min(1).max(10_000),
});

/** `dev ask`: one Dev's question to another in the turn's chat, answered to the asker only. */
async function ask(deps: BoxApiDeps, request: Request) {
	const claims = await requestTurn(deps.keys, request.headers);
	const body = question.parse(await request.json());
	const answer = await askDev(deps.turns, claims, body.dev, body.question);
	return json(200, { answer });
}

const notices = z.object({ text: z.string().trim().min(1).max(40_000) });

/** The runner's notices of background work that ended while no turn ran in the chat. */
async function notice(deps: BoxApiDeps, request: Request) {
	const claims = await requestTurn(deps.keys, request.headers, {
		background: true,
	});
	const { text } = notices.parse(await request.json());
	await enqueueNoticeTurn(deps.turns, claims, text);
	return new Response(null, { status: 202 });
}

const fileShare = z.object({
	name: z
		.string()
		.trim()
		.min(1)
		.max(200)
		.transform((name) => name.split(/[\\/]/).at(-1) ?? name),
	type: z.string().trim().min(1).max(200).default("application/octet-stream"),
	message: z.string().trim().max(TEXT_MAX).default(""),
});

/** `dev file share`: the file's bytes as the body, its name, type and caption in the query. */
async function shareFile(deps: BoxApiDeps, request: Request) {
	const claims = await requestTurn(deps.keys, request.headers);
	const query = new URL(request.url).searchParams;
	const input = fileShare.parse({
		name: query.get("name") ?? "",
		type: query.get("type") ?? undefined,
		message: query.get("message") ?? undefined,
	});
	const bytes = new Uint8Array(await request.arrayBuffer());
	if (bytes.byteLength === 0 || bytes.byteLength > DEV_FILE_MAX_BYTES) {
		throw new BoxRequestError(
			413,
			"too_large",
			"A shared file is between 1 byte and 25 MB",
		);
	}
	const shared = await shareDevFile(claims, {
		name: input.name,
		contentType: input.type,
		bytes,
		text: input.message,
	});
	if (!shared) {
		throw new BoxRequestError(
			409,
			"not_a_reply",
			"This turn can't post in the chat",
		);
	}
	return json(201, shared);
}

const taskComment = z.object({ text: z.string().trim().min(1).max(10_000) });

/** `dev task`: a Dev's work on the tasks of its turn's chat. */
async function tasks(deps: BoxApiDeps, request: Request, path: string) {
	const claims = await requestTurn(deps.keys, request.headers);
	const actor = await devActor(claims);
	const now = new Date();
	if (path === "/cli/tasks") {
		const input = cliTaskInput.parse(await request.json());
		const { task } = await createChatTask(
			deps.turns,
			actor,
			claims.groupId,
			cliFields(input, now),
		);
		const [view] = task ? await cliTasks([task]) : [];
		return json(201, { task: view });
	}
	const action =
		/^\/cli\/tasks\/([0-9a-f-]{36})\/(update|done|reopen|start|comments|delete)$/.exec(
			path,
		);
	const taskId = action?.[1];
	if (!taskId)
		return json(404, { code: "not_found", message: "Unknown route" });
	if (action[2] === "comments") {
		const { text } = taskComment.parse(await request.json());
		await commentOnChatTask(deps.turns, actor, taskId, text);
		return json(201, { logged: true });
	}
	if (action[2] === "delete") {
		await deleteChatTask(deps.turns, actor, taskId);
		return new Response(null, { status: 204 });
	}
	const task =
		action[2] === "start"
			? await startChatTask(deps.turns, actor, taskId)
			: await updateChatTask(
					deps.turns,
					actor,
					taskId,
					action[2] === "update"
						? cliFields(cliTaskPatch.parse(await request.json()), now)
						: { status: action[2] === "done" ? "done" : "todo" },
				);
	const [view] = await cliTasks([task]);
	return json(200, { task: view });
}

/** `dev trigger`: a Dev's changes to its own triggers. */
async function changeTriggers(
	deps: BoxApiDeps,
	request: Request,
	path: string,
) {
	const claims = await requestTurn(deps.keys, request.headers);
	if (path === "/cli/triggers")
		return json(201, await addTrigger(claims, await request.json()));
	const [, id, action] =
		/^\/cli\/triggers\/([^/]{1,64})\/(update|pause|resume|remove)$/.exec(
			path,
		) ?? [];
	if (!id) return json(404, { code: "not_found", message: "Unknown route" });
	if (action === "remove") {
		await removeTrigger(claims, id);
		return new Response(null, { status: 204 });
	}
	return json(
		200,
		action === "update"
			? await updateTrigger(claims, id, await request.json())
			: await switchTrigger(claims, id, action === "resume"),
	);
}

/** `dev thread`: what the Dev does from the main conversation in the chat's threads. */
async function changeThreads(deps: BoxApiDeps, request: Request, path: string) {
	const claims = await requestTurn(deps.keys, request.headers);
	if (path === "/cli/threads")
		return json(
			201,
			await startThread(deps.turns, claims, await request.json()),
		);
	const [, id, action] =
		/^\/cli\/threads\/([^/]{1,64})\/(messages|stop)$/.exec(path) ?? [];
	if (!id) return json(404, { code: "not_found", message: "Unknown route" });
	return action === "stop"
		? json(200, await stopThread(deps.turns, claims, id))
		: json(
				201,
				await sendToThread(deps.turns, claims, id, await request.json()),
			);
}

const noteText = z.object({ text: z.string().trim().min(1).max(2_000) });

const waitSeconds = z.coerce
	.number()
	.int()
	.min(0)
	.max(MAX_WAIT_S)
	.default(MAX_WAIT_S);

const readLimit = z.coerce.number().int().min(1).max(200).default(20);

const searchQuery = z.object({
	q: z.string().trim().min(1, "Say what to search for").max(200),
	limit: z.coerce.number().int().min(1).max(SEARCH_LIMIT).optional(),
	before: z.string().max(500).optional(),
});

const aroundCount = z.coerce.number().int().min(0).max(AROUND_MAX).optional();
const aroundQuery = z.object({ before: aroundCount, after: aroundCount });

/** What a Dev reads of its chats: `/cli/messages?limit=`, `/cli/search?q=`, `/cli/messages/:id/around` and `/cli/members`. */
async function read(deps: BoxApiDeps, request: Request, path: string) {
	const claims = await requestTurn(deps.keys, request.headers, {
		background: true,
	});
	if (path === "/cli/messages") {
		const limit = readLimit.parse(
			new URL(request.url).searchParams.get("limit") ?? undefined,
		);
		const { messages } = await chatForDev(claims, limit);
		return json(200, { messages });
	}
	if (path === "/cli/search") {
		const query = searchQuery.parse(
			Object.fromEntries(new URL(request.url).searchParams),
		);
		return json(200, await searchChats(claims, { ...query, query: query.q }));
	}
	const around = /^\/cli\/messages\/([^/]{1,64})\/around$/.exec(path);
	if (around?.[1]) {
		const counts = aroundQuery.parse(
			Object.fromEntries(new URL(request.url).searchParams),
		);
		return json(
			200,
			await readChatAround(claims, { messageId: around[1], ...counts }),
		);
	}
	if (path === "/cli/triggers" || path === "/cli/triggers/events") {
		const query = Object.fromEntries(new URL(request.url).searchParams);
		return json(
			200,
			path === "/cli/triggers"
				? await listTriggers(claims, query)
				: await listEvents(claims, query),
		);
	}
	if (path === "/cli/triggers/apps")
		return json(200, await triggerApps(claims));
	const event = /^\/cli\/triggers\/events\/([^/]{1,64})$/.exec(path);
	if (event?.[1]) return json(200, await showEvent(claims, event[1]));
	const threadId = /^\/cli\/threads\/([^/]{1,64})\/messages$/.exec(path)?.[1];
	if (path === "/cli/threads" || threadId) {
		const query = Object.fromEntries(new URL(request.url).searchParams);
		return json(
			200,
			threadId
				? await readThread(deps.turns, claims, threadId, query)
				: await listThreads(deps.turns, claims, query),
		);
	}
	const answer = /^\/cli\/questions\/([0-9a-f-]{36})\/answer$/.exec(path);
	if (answer?.[1]) {
		const wait = waitSeconds.parse(
			new URL(request.url).searchParams.get("wait") ?? undefined,
		);
		return json(200, await waitForAnswer(claims, answer[1], wait));
	}
	if (path === "/cli/files") {
		return json(200, { files: await chatFiles(claims.groupId) });
	}
	if (path === "/cli/tasks") {
		const query = cliTaskQuery.parse(
			Object.fromEntries(new URL(request.url).searchParams),
		);
		return json(200, await listCliTasks(claims.groupId, claims.agentId, query));
	}
	const shown = /^\/cli\/tasks\/([0-9a-f-]{36})$/.exec(path);
	if (shown?.[1]) {
		const { task, activity } = await chatTaskDetail(
			await devActor(claims),
			shown[1],
		);
		const [view] = await cliTasks([task]);
		return json(200, { task: view, activity });
	}
	const content = /^\/cli\/files\/([0-9a-f-]{36})\/content$/.exec(path);
	if (content?.[1]) {
		const found = await chatFileContent(claims.groupId, content[1]);
		if (!found)
			return json(404, {
				code: "not_found",
				message: "No such file in this chat",
			});
		return new Response(found.body, {
			headers: {
				"content-type": found.file.contentType,
				"x-dev-file-name": encodeURIComponent(found.file.name),
			},
		});
	}
	if (path === "/cli/members") {
		const { people, devs } = await chatForDev(claims, 1);
		const lent = await lentPlugins(devs.map((dev) => dev.id));
		const lentTo = (devId: string) =>
			lent.flatMap(({ agentId, app }) => (agentId === devId ? [app] : []));
		return json(200, {
			people,
			devs: devs.map((dev) =>
				ownedByGroup(dev)
					? {
							...dev,
							paradevAccess: lentTo(dev.id).includes(PARADEV_APP),
							plugins: lentTo(dev.id).filter((app) => app !== PARADEV_APP),
						}
					: dev,
			),
		});
	}
	return json(404, { code: "not_found", message: "Unknown route" });
}

/**
 * What a box calls the API for. `path` is the part after the mount point:
 * `/cli/reply` (the Dev's reply, which ends its turn's live view),
 * `/cli/messages` (an update mid-turn), `/cli/turns/:id/settled` (the
 * runner's callback), `/jobs/:jobId/events` (a job's watcher says it
 * ended or matched lines) and `/model/*`.
 */
export async function handleBoxRequest(
	deps: BoxApiDeps,
	request: Request,
	path: string,
): Promise<Response> {
	try {
		if (request.method === "GET") return await read(deps, request, path);
		if (request.method !== "POST") return json(405, { message: "Not allowed" });
		if (path.startsWith("/model/")) {
			return await model(deps, request, path.slice("/model".length));
		}
		const settle = /^\/cli\/turns\/([^/]+)\/settled$/.exec(path);
		if (settle?.[1]) return await settled(deps, request, settle[1]);
		const job = /^\/jobs\/([A-Za-z0-9_-]{1,100})\/events$/.exec(path);
		if (job?.[1]) return await jobEvent(deps, request, job[1]);
		await refuseHelperChange(deps.keys, request.headers);
		if (path === "/cli/triggers" || path.startsWith("/cli/triggers/")) {
			return await changeTriggers(deps, request, path);
		}
		if (path === "/cli/threads" || path.startsWith("/cli/threads/")) {
			return await changeThreads(deps, request, path);
		}
		if (path === "/cli/ask") return await ask(deps, request);
		if (path === "/cli/notifications") return await notice(deps, request);
		if (path === "/cli/files") return await shareFile(deps, request);
		if (path === "/cli/notify") {
			const claims = await requestTurn(deps.keys, request.headers);
			const { text } = noteText.parse(await request.json());
			await postDevNote(claims, `says: ${text}`);
			return new Response(null, { status: 204 });
		}
		if (path === "/cli/questions") {
			const claims = await requestTurn(deps.keys, request.headers);
			const asked = askSchema.parse(await request.json());
			return json(201, { question: await askQuestion(claims, asked) });
		}
		const settling =
			/^\/cli\/questions\/([0-9a-f-]{36})\/(release|cancel)$/.exec(path);
		if (settling?.[1]) {
			const claims = await requestTurn(deps.keys, request.headers);
			if (settling[2] === "release") {
				return json(200, await releaseQuestion(claims, settling[1]));
			}
			await cancelQuestion(claims, settling[1]);
			return new Response(null, { status: 204 });
		}
		if (path === "/cli/tasks" || path.startsWith("/cli/tasks/")) {
			return await tasks(deps, request, path);
		}
		if (path === "/cli/reply") return await message(deps, request, true);
		if (path === "/cli/messages") return await message(deps, request, false);
		return json(404, { code: "not_found", message: "Unknown route" });
	} catch (error) {
		if (error instanceof AskError) {
			return json(error.status, { code: "ask", message: error.message });
		}
		if (
			error instanceof BoxRequestError ||
			error instanceof QuestionError ||
			error instanceof TaskError
		) {
			return json(error.status, { code: error.code, message: error.message });
		}
		if (error instanceof z.ZodError) {
			return json(400, {
				code: "invalid",
				message: error.issues[0]?.message ?? "Invalid request",
			});
		}
		console.error("[chats] box request failed:", error);
		return json(500, { code: "error", message: "Something went wrong" });
	}
}
