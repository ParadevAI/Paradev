import { expect, test } from "bun:test";
import { dbWs } from "@superset/db/client";
import { accountBanEvents, users } from "@superset/db/schema";
import { eq } from "drizzle-orm";
import { lockCredentialOwner } from "./lock-credential-owner";

test("the credential write rejects a provider exchange that ran across a ban and lift", async () => {
	await dbWs.transaction(async (tx) => {
		const userId = crypto.randomUUID();
		await tx.insert(users).values({
			id: userId,
			name: "Fixture",
			email: `${userId}@example.test`,
		});
		const actorId = crypto.randomUUID();
		const original = new Date(1000);
		const save = (at: Date) => lockCredentialOwner(tx, userId, at);
		await save(original);
		for (const banned of [true, false]) {
			await tx.insert(accountBanEvents).values({
				userId,
				actorId,
				banned,
				reason: "test",
				createdAt: new Date(banned ? 2000 : 3000),
			});
			await expect(save(original)).rejects.toMatchObject({
				code: "FORBIDDEN",
			});
		}
		await save(new Date(4000));
		await tx
			.delete(accountBanEvents)
			.where(eq(accountBanEvents.userId, userId));
		await tx.delete(users).where(eq(users.id, userId));
	});
});
