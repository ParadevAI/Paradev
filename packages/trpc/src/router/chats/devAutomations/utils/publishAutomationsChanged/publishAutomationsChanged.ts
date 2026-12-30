import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import { publishChats } from "../../../publish";

/** Tells the chat's open Triggers pages to load again: an automation there changed, or a run of one started or ended. */
export function publishAutomationsChanged(groupId: string) {
	publishChats(chatsGroupChannel(groupId), {
		type: "dev_automations.changed",
		groupId,
	});
}
