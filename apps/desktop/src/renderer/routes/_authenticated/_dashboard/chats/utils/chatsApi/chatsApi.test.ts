import { describe, expect, mock, test } from "bun:test";
import { ApiError } from "@superset/chats-sync";
import { TRPCClientError } from "@trpc/client";
import { createChatsApi, toApiError } from "./chatsApi";

describe("toApiError", () => {
	test("an error the API answered with becomes an ApiError with its status", () => {
		const refused = new TRPCClientError("Group not found", {
			result: { error: { data: { httpStatus: 404, code: "NOT_FOUND" } } },
		} as never);
		const mapped = toApiError(refused);
		expect(mapped).toBeInstanceOf(ApiError);
		expect((mapped as ApiError).status).toBe(404);
		expect((mapped as ApiError).code).toBe("not_found");
	});

	test("a request that never reached the API stays a plain error, so it is retried", () => {
		const offline = new TypeError("Failed to fetch");
		const wrapped = new TRPCClientError("Failed to fetch", { cause: offline });
		expect(toApiError(wrapped)).toBe(offline);
		expect(toApiError(offline)).toBe(offline);
	});
});

test("a message in a thread names the thread; one in the chat does not", async () => {
	const mutate = mock(async (_input: { threadId?: string }) => ({}));
	const client = { chats: { sendMessage: { mutate } } };
	const api = createChatsApi(client as never, "org-1");
	const body = { text: "Hi", clientId: "c1" };
	await api.inThread("thread-1").sendMessage("group-1", body);
	await api.sendMessage("group-1", body);
	expect(mutate.mock.calls.map(([input]) => input.threadId)).toEqual([
		"thread-1",
		undefined,
	]);
	expect(mutate.mock.calls[1]?.[0]).not.toHaveProperty("threadId");
});
