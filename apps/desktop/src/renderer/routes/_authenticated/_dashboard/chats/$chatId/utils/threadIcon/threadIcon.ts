import {
	type ChatState,
	openingEvent,
	type Thread,
} from "@superset/chats-core";
import type { IconType } from "react-icons";
import { LuMessageSquare, LuSquareCheck, LuZap } from "react-icons/lu";
import { triggerProvider } from "../describeTrigger";

/** What a thread came from: a task, the app its trigger listens to, or someone who started it. */
export function threadIcon(state: ChatState, thread: Thread | null): IconType {
	if (thread?.taskId) return LuSquareCheck;
	if (!thread?.automationId) return LuMessageSquare;
	const source = openingEvent(state, thread)?.source;
	return (source && triggerProvider(source)?.icon) || LuZap;
}
