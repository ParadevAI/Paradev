import type {
	ChatActions,
	PostReply,
	PostSketch,
	PostUpdate,
	QuestionApi,
	QuestionStatus,
	ReportEvents,
	SketchResult,
} from "@superset/dev-runtime/chatTools";

/** The body both tools post: the text, and the message it quotes when there is one. */
const withReplyTo = (text: string, replyTo: string | undefined) =>
	replyTo ? { text, replyTo } : { text };

/**
 * `POST <api>/cli/reply`, naming the chat (the box's proxy adds its credential): the API posts it as the Dev's
 * message, its reply in the running turn, and refuses it for a turn whose words go elsewhere (a task, an ask).
 */
function repliesOverHttp(apiUrl: string, chatId: string): PostReply {
	const url = `${apiUrl.replace(/\/+$/, "")}/cli/reply`;
	return async (text, replyTo) => {
		const res = await fetch(url, {
			method: "POST",
			headers: { "x-dev-chat": chatId, "content-type": "application/json" },
			body: JSON.stringify(withReplyTo(text, replyTo)),
		});
		if (!res.ok) {
			const error = (await res.json().catch(() => ({}))) as {
				message?: string;
			};
			throw new Error(error.message ?? `The API answered ${res.status}`);
		}
	};
}

/**
 * `POST <api>/cli/messages`, naming the chat (the box's proxy adds its credential): the API posts it as the Dev's
 * message in its running turn there, at once.
 */
function updatesOverHttp(apiUrl: string, chatId: string): PostUpdate {
	const url = `${apiUrl.replace(/\/+$/, "")}/cli/messages`;
	return async (text, replyTo) => {
		const res = await fetch(url, {
			method: "POST",
			headers: { "x-dev-chat": chatId, "content-type": "application/json" },
			body: JSON.stringify(withReplyTo(text, replyTo)),
		});
		if (!res.ok) {
			const error = (await res.json().catch(() => ({}))) as {
				message?: string;
			};
			throw new Error(error.message ?? `The API answered ${res.status}`);
		}
	};
}

/** An API error with its status, so the dialog can tell a refusal from a dropped connection. */
class ApiError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

/**
 * The question calls over HTTP, naming the chat (the box's proxy adds its credential); they act as the Dev's running
 * turn there. Answers come back by long poll rather than a call into the box: the box only ever calls out, through the
 * same proxy as every other request, any API instance can answer the poll (answers are in Postgres), and a dropped
 * poll is simply asked again.
 */
function questionsOverHttp(apiUrl: string, chatId: string): QuestionApi {
	const base = apiUrl.replace(/\/+$/, "");
	async function call<T>(
		method: string,
		path: string,
		body?: unknown,
		signal?: AbortSignal,
	): Promise<T> {
		const res = await fetch(`${base}${path}`, {
			method,
			headers: {
				"x-dev-chat": chatId,
				...(body === undefined ? {} : { "content-type": "application/json" }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
			signal,
		});
		if (!res.ok) {
			const error = (await res.json().catch(() => ({}))) as {
				message?: string;
			};
			throw new ApiError(
				res.status,
				error.message ?? `The API answered ${res.status}`,
			);
		}
		return (res.status === 204 ? undefined : await res.json()) as T;
	}
	return {
		ask: async (card) =>
			(await call<{ question: { id: string } }>("POST", "/cli/questions", card))
				.question,
		wait: (id, signal) =>
			call<QuestionStatus>(
				"GET",
				`/cli/questions/${id}/answer`,
				undefined,
				signal,
			),
		release: (id) =>
			call<QuestionStatus>("POST", `/cli/questions/${id}/release`),
		cancel: (id) => call("POST", `/cli/questions/${id}/cancel`),
		notify: (text) => call("POST", "/cli/notify", { text }),
	};
}
/** `POST <api>/cli/triggers/events/report`, naming the chat (the box's proxy adds its credential). */
function reportsOverHttp(apiUrl: string, chatId: string): ReportEvents {
	const url = `${apiUrl.replace(/\/+$/, "")}/cli/triggers/events/report`;
	return async (events) => {
		const res = await fetch(url, {
			method: "POST",
			headers: { "x-dev-chat": chatId, "content-type": "application/json" },
			body: JSON.stringify({ events }),
		});
		const body = (await res.json().catch(() => ({}))) as {
			message?: string;
			reported?: number;
		};
		if (!res.ok)
			throw new Error(body.message ?? `The API answered ${res.status}`);
		return body.reported ?? events.length;
	};
}

/** `POST <api>/cli/sketches`, naming the chat (the box's proxy adds its credential). */
function sketchesOverHttp(apiUrl: string, chatId: string): PostSketch {
	const url = `${apiUrl.replace(/\/+$/, "")}/cli/sketches`;
	return async (sketch) => {
		const res = await fetch(url, {
			method: "POST",
			headers: { "x-dev-chat": chatId, "content-type": "application/json" },
			body: JSON.stringify(sketch),
		});
		const body = (await res.json().catch(() => ({}))) as SketchResult & {
			message?: string;
		};
		if (!res.ok)
			throw new Error(body.message ?? `The API answered ${res.status}`);
		return body;
	};
}

/** The chat tools' actions for one chat, over the API's `/cli/*` routes. */
export function chatActionsOverHttp(
	apiUrl: string,
	chatId: string,
): ChatActions {
	return {
		reply: repliesOverHttp(apiUrl, chatId),
		sendUpdate: updatesOverHttp(apiUrl, chatId),
		questions: questionsOverHttp(apiUrl, chatId),
		sketch: sketchesOverHttp(apiUrl, chatId),
		reportEvents: reportsOverHttp(apiUrl, chatId),
	};
}
