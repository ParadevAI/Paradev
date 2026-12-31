import { randomUUID } from "expo-crypto";
import { useCallback, useState } from "react";
import { type ChatHost, getChatTransport } from "@/lib/chat";
import { errorCopy } from "@/lib/errors";
import { resumeChat } from "../../utils/resumeChat";
import { type ChatLiveness, useChatLiveness } from "./hooks/useChatLiveness";
import { type ChatRecovery, useChatRecovery } from "./hooks/useChatRecovery";
import { useReplacementHold } from "./hooks/useReplacementHold";

export interface ChatHold {
	/** Prompts wait: the chat is checked or resumed. */
	held: boolean;
	stopped: ChatRecovery["stopped"];
	resume: () => void;
	recheck: () => void;
	checking: boolean;
	checkedAt: number;
	/** The box's row for the chat: undefined until it answers, null when it has none. */
	session: ChatLiveness["session"] | undefined;
	/** The box has the chat and no agent runs it. */
	agentGone: boolean;
}

/** Desktop AcpChatPane's checks for one chat: whether the box runs it, and its resume. */
export function useChatHold({
	sessionId,
	workspaceId,
	host,
	hostUrl,
	hostReady,
	onReplaced,
}: {
	sessionId: string;
	workspaceId: string;
	host: ChatHost;
	hostUrl: string;
	hostReady?: boolean;
	/** The resumed chat runs under a new session id. */
	onReplaced: (sessionId: string) => void;
}): ChatHold {
	const answers = hostReady !== false;
	const [connection, setConnection] = useState(0);
	const [answered, setAnswered] = useState(answers);
	if (answered !== answers) {
		setAnswered(answers);
		if (answers) setConnection((count) => count + 1);
	}
	const liveness = useChatLiveness(
		hostUrl,
		answers ? sessionId : null,
		connection,
	);
	const checking = !answers || liveness.checking;

	const holdReplacement = useReplacementHold(hostUrl, host);
	const resume = useCallback(
		async (chat: { harness: string; harnessSessionId: string }) => {
			const next = await resumeChat({
				transport: getChatTransport(hostUrl),
				workspaceId,
				chat: { sessionId, ...chat },
				commandId: randomUUID(),
			});
			if (next === sessionId) return;
			await holdReplacement(next);
			onReplaced(next);
		},
		[hostUrl, workspaceId, sessionId, holdReplacement, onReplaced],
	);
	const recovery = useChatRecovery({
		check: liveness.check,
		checking,
		recheck: liveness.recheck,
		resume,
		describe: errorCopy,
	});
	return {
		held: recovery.holding,
		stopped: recovery.stopped,
		resume: recovery.resume,
		recheck: liveness.recheck,
		checking,
		checkedAt: liveness.checkedAt,
		session: liveness.check?.session,
		agentGone:
			liveness.check?.live === false && liveness.check.session !== null,
	};
}
