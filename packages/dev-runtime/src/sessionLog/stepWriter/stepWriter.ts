import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import { toAcpUpdates } from "../eventMap/eventMap.ts";
import {
	type AcpUpdate,
	type AppendInput,
	type SessionLog,
	stepKey,
} from "../sessionLog/sessionLog.ts";
import { boundEntry } from "./utils/boundEntry/index.ts";

export {
	LEFT_OUT_OF_LOG,
	MAX_LOG_ENTRY_CHARS,
} from "./utils/boundEntry/index.ts";

export interface StepWriter {
	event(event: AgentSessionEvent): Promise<void>;
	/** An update that is not a pi event, such as a question card. */
	update(update: AcpUpdate): void;
	/** Writes what it has now: call it when the step ends, with the turn's start or end when it has one. */
	flush(extra?: Pick<AppendInput, "turnStart" | "turnEnd">): Promise<void>;
}

export const STEP_OWNED_ELSEWHERE =
	"The session log already has this step's attempt: another run of it is writing";

/**
 * Writes one step's live updates to the session log in batches, one at each model answer, so a step makes a few
 * writes rather than one per token. Batches are numbered from 0 in each attempt. A key the log already has means
 * another run of the same attempt writes too, so the write fails rather than mix the two runs' entries.
 * `transcript` gives the session entries not written yet; each batch takes them.
 */
export function createStepWriter(options: {
	log: SessionLog;
	turnId: string;
	step: number;
	attempt: number;
	transcript?: () => unknown[];
}): StepWriter {
	let buffer: AcpUpdate[] = [];
	let batch = 0;
	let writing: Promise<void> = Promise.resolve();
	const write = async (extra?: Pick<AppendInput, "turnStart" | "turnEnd">) => {
		const transcript = options.transcript?.() ?? [];
		if (buffer.length === 0 && transcript.length === 0 && !extra) return;
		const acp = buffer;
		buffer = [];
		const { duplicate } = await options.log.append({
			stepKey: stepKey({ ...options, batch: batch++ }),
			turnId: options.turnId,
			...(acp.length ? { acp: acp.map((update) => boundEntry(update)) } : {}),
			...(transcript.length
				? { transcript: transcript.map((entry) => boundEntry(entry)) }
				: {}),
			...extra,
		});
		if (duplicate) throw new Error(STEP_OWNED_ELSEWHERE);
	};
	const flush = (extra?: Pick<AppendInput, "turnStart" | "turnEnd">) => {
		writing = writing.then(() => write(extra));
		return writing;
	};
	return {
		async event(event) {
			buffer.push(...(toAcpUpdates(event) as AcpUpdate[]));
			if (event.type === "message_end" && event.message.role === "assistant")
				await flush();
		},
		update(update) {
			buffer.push(update);
		},
		flush,
	};
}
