import { env } from "../../../../env";
import type { ThreadRow } from "../threads";

/** A thread's address, as a message links to it. */
export const threadLink = (thread: Pick<ThreadRow, "id" | "groupId">) =>
	`${env.NEXT_PUBLIC_WEB_URL.replace(/\/+$/, "")}/chats/${thread.groupId}/threads/${thread.id}`;

/** `[title](address)`, whatever the title has in it. */
export const threadLinkText = (
	thread: Pick<ThreadRow, "id" | "groupId">,
	title: string,
) => `[${title.replace(/[[\]\\]/g, "\\$&")}](${threadLink(thread)})`;
