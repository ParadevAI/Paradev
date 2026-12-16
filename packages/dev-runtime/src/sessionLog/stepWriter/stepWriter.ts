import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import { toAcpUpdates } from "../eventMap/eventMap.ts";
import {
	type AcpUpdate,
	type SessionLog,
	stepKey,
} from "../sessionLog/sessionLog.ts";

export interface StepWriter {
	/** Takes one pi event; at each model answer it writes what it has. */
	event(event: AgentSessionEvent): Promise<void>;
	/** Writes what it has now: call it when the step ends. */
	flush(): Promise<void>;
}

/**
 * Writes one step's live updates to the session log in batches, one at each model answer, so a step makes a few
 * writes rather than one per token. Batches are numbered from 0, so a retried step makes the same keys and the log
 * drops what it already has.
 */
export function createStepWriter(options: {
	log: SessionLog;
	turnId: string;
	step: number;
	attempt: number;
}): StepWriter {
	let buffer: AcpUpdate[] = [];
	let batch = 0;
	const flush = async () => {
		if (buffer.length === 0) return;
		const acp = buffer;
		buffer = [];
		await options.log.append({
			stepKey: stepKey({ ...options, batch: batch++ }),
			turnId: options.turnId,
			acp,
		});
	};
	return {
		async event(event) {
			buffer.push(...(toAcpUpdates(event) as AcpUpdate[]));
			if (event.type === "message_end" && event.message.role === "assistant")
				await flush();
		},
		flush,
	};
}
