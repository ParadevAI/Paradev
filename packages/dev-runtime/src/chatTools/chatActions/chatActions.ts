import type { ShowConnectCard } from "../../apps/connectCard/index.ts";
import type { QuestionApi } from "../chatUi/chatUi.ts";
import type { PostReply } from "../replyTool/replyTool.ts";
import type { ReportEvents } from "../reportEventsTool/reportEventsTool.ts";
import type { PostSketch } from "../sketchTool/sketchTool.ts";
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
	reportEvents: ReportEvents;
	/** Where the turn's owner can connect an app a tool needs; absent, an app's missing connection is a tool error. */
	connect?: ShowConnectCard;
	/** The message a `reply` or `send_update` call posted, so a retried step does not post it again. */
	findByToolCall?: (
		toolCallId: string,
	) => Promise<{ messageId: string } | null>;
}
