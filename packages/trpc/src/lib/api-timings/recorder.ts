import {
	API_TIMING_FIELDS,
	API_TIMINGS_DISABLED_KEY,
	API_TIMINGS_TTL_SECONDS,
	type ApiTimingKind,
	apiTimingBucketField,
	apiTimingBucketIndex,
	apiTimingHour,
	apiTimingIndexKey,
	apiTimingKey,
	apiTimingProcedureId,
} from "@superset/shared/api-timings";

export type ApiTimingOutcome = "ok" | "client_error" | "server_error";

export interface ApiTiming {
	kind: ApiTimingKind;
	path: string;
	outcome: ApiTimingOutcome;
	durationMs: number;
}

export interface ApiTimingPipeline {
	hincrby(key: string, field: string, increment: number): unknown;
	sadd(key: string, member: string): unknown;
	expire(key: string, seconds: number): unknown;
	exec(): Promise<unknown>;
}

export interface ApiTimingStore {
	get(key: string): Promise<unknown>;
	pipeline(): ApiTimingPipeline;
}

export interface ApiTimingRecorderOptions {
	store: ApiTimingStore;
	now: () => number;
	defer: (work: Promise<unknown>) => void;
	onError: (error: unknown) => void;
}

interface PendingCounters {
	hour: string;
	procedureId: string;
	fields: Map<string, number>;
}

export const KILL_SWITCH_RECHECK_MS = 60_000;
export const ERROR_REPORT_INTERVAL_MS = 60_000;
export const MAX_PENDING_KEYS = 2_000;
const MAX_BATCHES_PER_FLUSH = 3;

export function createApiTimingRecorder({
	store,
	now,
	defer,
	onError,
}: ApiTimingRecorderOptions) {
	let pending = new Map<string, PendingCounters>();
	let flushing = false;
	let disabled = false;
	let killSwitchReadAt = Number.NEGATIVE_INFINITY;
	let errorReportedAt = Number.NEGATIVE_INFINITY;
	let announcedHour = "";
	let announced = new Set<string>();

	function report(error: unknown) {
		const at = now();
		if (at - errorReportedAt < ERROR_REPORT_INTERVAL_MS) return;
		errorReportedAt = at;
		onError(error);
	}

	function killSwitchIsFresh() {
		return now() - killSwitchReadAt < KILL_SWITCH_RECHECK_MS;
	}

	async function writeBatch(batch: Map<string, PendingCounters>) {
		const pipeline = store.pipeline();
		const newKeys: string[] = [];
		const newIndexKeys = new Set<string>();
		for (const [key, { hour, procedureId, fields }] of batch) {
			for (const [field, increment] of fields) {
				pipeline.hincrby(key, field, increment);
			}
			if (hour !== announcedHour) {
				announcedHour = hour;
				announced = new Set();
			}
			if (announced.has(key)) continue;
			newKeys.push(key);
			const indexKey = apiTimingIndexKey(hour);
			newIndexKeys.add(indexKey);
			pipeline.expire(key, API_TIMINGS_TTL_SECONDS);
			pipeline.sadd(indexKey, procedureId);
		}
		for (const indexKey of newIndexKeys) {
			pipeline.expire(indexKey, API_TIMINGS_TTL_SECONDS);
		}
		await pipeline.exec();
		for (const key of newKeys) announced.add(key);
	}

	async function flush() {
		try {
			for (let batches = 0; batches < MAX_BATCHES_PER_FLUSH; batches++) {
				if (pending.size === 0) return;
				if (!killSwitchIsFresh()) {
					disabled = Boolean(await store.get(API_TIMINGS_DISABLED_KEY));
					killSwitchReadAt = now();
				}
				const batch = pending;
				pending = new Map();
				if (disabled) return;
				await writeBatch(batch);
			}
		} catch (error) {
			pending = new Map();
			report(error);
		} finally {
			flushing = false;
		}
	}

	function add(fields: Map<string, number>, field: string, increment: number) {
		fields.set(field, (fields.get(field) ?? 0) + increment);
	}

	function record({ kind, path, outcome, durationMs }: ApiTiming) {
		try {
			if (disabled && killSwitchIsFresh()) return;
			const hour = apiTimingHour(now());
			const procedureId = apiTimingProcedureId(kind, path);
			const key = apiTimingKey(hour, procedureId);
			let counters = pending.get(key);
			if (!counters) {
				if (pending.size >= MAX_PENDING_KEYS) return;
				counters = { hour, procedureId, fields: new Map() };
				pending.set(key, counters);
			}
			const elapsedMs = Number.isFinite(durationMs)
				? Math.max(0, Math.round(durationMs))
				: 0;
			add(counters.fields, API_TIMING_FIELDS.count, 1);
			add(counters.fields, API_TIMING_FIELDS.durationMsSum, elapsedMs);
			add(
				counters.fields,
				apiTimingBucketField(apiTimingBucketIndex(elapsedMs)),
				1,
			);
			if (outcome === "client_error") {
				add(counters.fields, API_TIMING_FIELDS.clientError, 1);
			}
			if (outcome === "server_error") {
				add(counters.fields, API_TIMING_FIELDS.serverError, 1);
			}
			if (flushing) return;
			flushing = true;
			defer(flush());
		} catch (error) {
			report(error);
		}
	}

	return { record };
}
