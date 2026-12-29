import { acceptsCredential } from "@superset/auth/account-access";
import type { dbWs } from "@superset/db/client";
import { accountBanEvents, users } from "@superset/db/schema";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";

type Transaction = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];

// A provider exchange can span a ban and lift. Hold the same user row as
// setAccountBan until the personal credential write commits.
export async function lockCredentialOwner(
	tx: Transaction,
	userId: string,
	authorizedAt: Date | undefined,
) {
	const [owner] = await tx
		.select({ id: users.id })
		.from(users)
		.where(eq(users.id, userId))
		.for("share");
	const allowed =
		owner &&
		(await acceptsCredential(userId, authorizedAt ?? null, (id) =>
			tx.query.accountBanEvents.findFirst({
				columns: { id: true, createdAt: true, banned: true },
				where: eq(accountBanEvents.userId, id),
				orderBy: desc(accountBanEvents.id),
			}),
		));
	if (!allowed) throw new TRPCError({ code: "FORBIDDEN" });
}
