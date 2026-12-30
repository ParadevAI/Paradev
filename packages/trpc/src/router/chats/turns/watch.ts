import { db } from "@superset/db/client";
import { chatsGroupAgents, chatsTurns } from "@superset/db/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import { inPlace, mainOf } from "../threads/place";
import { signBoxToken } from "./box-tokens";
import type { TurnDeps } from "./engine";

/** Where a Dev's box streams its work, and a short-lived read-only token for one chat's session there. */
export interface WatchTicket {
	acpUrl: string;
	token: string;
	sessionId: string;
}

/**
 * A ticket to watch a Dev work in a chat it is in. The caller checks the
 * person is a member of that chat. Null when the Dev is not in the chat, has
 * no box running, or its current turn there runs as a function: that turn's
 * work is in the session log, not on the box.
 */
export async function watchTicket(
	deps: TurnDeps,
	devId: string,
	groupId: string,
): Promise<WatchTicket | null> {
	const [[link], [turn]] = await Promise.all([
		db
			.select({ agentId: chatsGroupAgents.agentId })
			.from(chatsGroupAgents)
			.where(
				and(
					eq(chatsGroupAgents.groupId, groupId),
					eq(chatsGroupAgents.agentId, devId),
				),
			),
		db
			.select({ runtime: chatsTurns.runtime })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.agentId, devId),
					inPlace(chatsTurns, mainOf({ groupId })),
					inArray(chatsTurns.status, ["queued", "running"]),
				),
			)
			.orderBy(desc(chatsTurns.createdAt))
			.limit(1),
	]);
	if (!link || turn?.runtime === "function") return null;
	const box = await deps.boxes.status(devId);
	if (!box?.url) return null;
	return {
		acpUrl: `${box.url.replace(/^http/, "ws")}/acp`,
		token: await signBoxToken(await deps.boxKeys(), {
			boxId: box.id,
			scope: "watch",
			sessionId: groupId,
		}),
		sessionId: groupId,
	};
}
