import { expect, test } from "bun:test";
import { type BoxRequestError, type TurnRow, tokenTurn } from "./box-auth";
import { generateBoxKeys, signTurnToken } from "./box-tokens";

const keys = await generateBoxKeys();
const turn: TurnRow = {
	id: "turn-1",
	agentId: "agent-1",
	groupId: "chat-1",
	userId: "user-1",
	status: "running",
};

async function headersFor(chat?: string) {
	const { token } = await signTurnToken(keys, {
		turnId: turn.id,
		agentId: turn.agentId,
		groupId: turn.groupId,
	});
	return new Headers({
		"x-dev-turn": token,
		...(chat ? { "x-dev-chat": chat } : {}),
	});
}

const refusal = (headers: Headers, row: TurnRow) =>
	tokenTurn(keys, headers, { findTurn: async () => row }).then(
		() => null,
		(error: BoxRequestError) => error.code,
	);

test("a running turn's token acts in that turn", async () => {
	expect(
		await tokenTurn(keys, await headersFor("chat-1"), {
			findTurn: async () => turn,
		}),
	).toEqual({
		agentId: "agent-1",
		groupId: "chat-1",
		userId: "user-1",
		turnId: "turn-1",
	});
});

test("an ended turn's token is refused", async () => {
	expect(await refusal(await headersFor(), { ...turn, status: "ended" })).toBe(
		"no_turn",
	);
});

test("a token for one chat is refused for another", async () => {
	expect(await refusal(await headersFor("chat-2"), turn)).toBe("forbidden");
	expect(
		await refusal(await headersFor(), { ...turn, groupId: "chat-2" }),
	).toBe("forbidden");
});
