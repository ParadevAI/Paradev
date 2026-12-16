import { expect, test } from "bun:test";
import { jwtVerify } from "jose";
import {
	generateBoxKeys,
	signBoxCredential,
	signBoxToken,
	signExecToken,
	signTurnToken,
	verifyBoxCredential,
	verifyTurnToken,
} from "./box-tokens";

test("a box credential names its Dev and box, and only this API's key signs one", async () => {
	const keys = await generateBoxKeys();
	const other = await generateBoxKeys();
	const credential = await signBoxCredential(keys, {
		agentId: "agent-1",
		boxId: "box-1",
	});
	expect(await verifyBoxCredential(keys, credential)).toEqual({
		agentId: "agent-1",
		boxId: "box-1",
	});
	expect(await verifyBoxCredential(other, credential)).toBeNull();
});

test("a token meant for a box is not a credential for the API", async () => {
	const keys = await generateBoxKeys();
	const token = await signBoxToken(keys, {
		boxId: "box-1",
		scope: "control",
		sessionId: "chat-1",
	});
	expect(await verifyBoxCredential(keys, token)).toBeNull();
});

test("an exec token is for one box until its stated end, and is not a credential for the API", async () => {
	const keys = await generateBoxKeys();
	const now = Date.UTC(2026, 11, 16, 12);
	const { token, expiresAt } = await signExecToken(keys, {
		boxId: "box-1",
		now,
	});
	const { payload } = await jwtVerify(token, keys.publicKey, {
		audience: "box-1",
		currentDate: new Date(now),
	});
	expect(payload.scope).toBe("exec");
	expect((payload.exp ?? 0) * 1000).toBe(expiresAt);
	expect(expiresAt).toBeGreaterThan(now);
	expect(await verifyBoxCredential(keys, token)).toBeNull();
});

test("a turn token names its turn, Dev and chat until its end, and is not a box credential", async () => {
	const keys = await generateBoxKeys();
	const now = Date.UTC(2026, 11, 16, 12);
	const claims = { turnId: "turn-1", agentId: "agent-1", groupId: "chat-1" };
	const { token, expiresAt } = await signTurnToken(keys, { ...claims, now });
	expect(await verifyTurnToken(keys, token, new Date(now))).toEqual(claims);
	expect(
		await verifyTurnToken(keys, token, new Date(expiresAt + 1000)),
	).toBeNull();
	expect(await verifyBoxCredential(keys, token)).toBeNull();
	const credential = await signBoxCredential(keys, {
		agentId: "agent-1",
		boxId: "box-1",
	});
	expect(await verifyTurnToken(keys, credential)).toBeNull();
});
