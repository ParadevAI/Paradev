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
	boundEntry,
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
 * another run of the same attempt writes too, so the write fails rather than mix the two runs' entries. A batch whose
 * write failed is sent again, under its key, before the next one: the log may have kept it, so a duplicate then is ours.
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
	let unsent: AppendInput | null = null;
	let writing: Promise<void> = Promise.resolve();
	const send = async (input: AppendInput, retry: boolean) => {
		const { duplicate } = await options.log.append(input);
		if (duplicate && !retry) throw new Error(STEP_OWNED_ELSEWHERE);
		unsent = null;
		batch++;
	};
	const write = async (extra?: Pick<AppendInput, "turnStart" | "turnEnd">) => {
		if (unsent) await send(unsent, true);
		const transcript = options.transcript?.() ?? [];
		if (buffer.length === 0 && transcript.length === 0 && !extra) return;
		const acp = buffer;
		buffer = [];
		unsent = {
			stepKey: stepKey({ ...options, batch }),
			turnId: options.turnId,
			...(acp.length ? { acp: acp.map((update) => boundEntry(update)) } : {}),
			...(transcript.length
				? { transcript: transcript.map((entry) => boundEntry(entry)) }
				: {}),
			...extra,
		};
		await send(unsent, false);
	};
	const flush = (extra?: Pick<AppendInput, "turnStart" | "turnEnd">) => {
		writing = writing.catch(() => {}).then(() => write(extra));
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
