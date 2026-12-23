import type { ShowConnectCard } from "../../apps/connectCard/index.ts";
import type { ShowSwitchOnCard } from "../../apps/switchOnCard/index.ts";
import type { QuestionApi } from "../chatUi/chatUi.ts";
import type { PostReply } from "../replyTool/replyTool.ts";
import type { ReportEvent } from "../reportEventTool/reportEventTool.ts";
import type { PostSketch } from "../sketchTool/sketchTool.ts";
import type { ThreadActions } from "../threadsTool/threadsTool.ts";
import type { TriggerActions } from "../triggersTool/triggersTool.ts";
import type { PostUpdate } from "../updateTool/updateTool.ts";

/**
 * What the chat tools do in the chat, as the Dev's running turn there. The caller gives it: the box calls the API's
 * `/cli/*` routes. A `questions` call that fails with a `status` under 500 is a refusal, and the question stops.
 */
export interface ChatActions {
	reply: PostReply;
	sendUpdate: PostUpdate;
	questions: QuestionApi;
	sketch: PostSketch;
	/** Where the turn's owner can connect an app a tool needs; absent, an app's missing connection is a tool error. */
	connect?: ShowConnectCard;
	/** Where the turn's owner can switch a plugin that is ready for them on for the Dev. */
	switchOn?: ShowSwitchOnCard;
	/** Present only in a turn that may have a trigger's events: records what the Dev did with one. */
	reportEvent?: ReportEvent;
	/** The ids (`#1a2b3c4d`) of the turn's events with no report yet, where a turn may have more than one. */
	openEvents?: () => Promise<string[]>;
	/** The Dev's own triggers. */
	triggers?: TriggerActions;
	/** Present only in a turn of the chat's main conversation, where threads are on. */
	threads?: ThreadActions;
	/** The message a call posted (a `reply`, a `send_update`, a trigger's change, a message to a thread), so a retried step does not post it again. */
	findByToolCall?: (
		toolCallId: string,
	) => Promise<{ messageId: string } | null>;
}
