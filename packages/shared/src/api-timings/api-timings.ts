export const API_TIMINGS_KEY_PREFIX = "api-timings:v1";
export const API_TIMINGS_DISABLED_KEY = `${API_TIMINGS_KEY_PREFIX}:disabled`;
export const API_TIMINGS_TTL_SECONDS = 35 * 24 * 60 * 60;

export const API_TIMING_KINDS = [
	"query",
	"mutation",
	"subscription",
	"mcp",
] as const;
export type ApiTimingKind = (typeof API_TIMING_KINDS)[number];

export const UNKNOWN_API_TIMING_PATH = "unknown";
const ROUTER_PATH_PATTERN = /^[A-Za-z0-9_.-]{1,128}$/;

export const API_TIMING_FIELDS = {
	count: "count",
	clientError: "client_error",
	serverError: "server_error",
	durationMsSum: "duration_ms_sum",
} as const;

export const API_TIMING_BUCKET_BOUNDS_MS = [
	5, 10, 20, 50, 100, 200, 500, 1_000, 2_000, 5_000, 10_000, 20_000, 30_000,
] as const;
export const API_TIMING_BUCKET_COUNT = API_TIMING_BUCKET_BOUNDS_MS.length + 1;

export interface ApiTimingCounters {
	count: number;
	clientErrors: number;
	serverErrors: number;
	durationMsSum: number;
	buckets: number[];
}

export interface ApiTimingPercentiles {
	p50: number;
	p95: number;
	p99: number;
}

export function apiTimingHour(epochMs: number): string {
	return new Date(epochMs).toISOString().slice(0, 13);
}

export function apiTimingProcedureId(
	kind: ApiTimingKind,
	path: string,
): string {
	const safePath = ROUTER_PATH_PATTERN.test(path)
		? path
		: UNKNOWN_API_TIMING_PATH;
	return `${kind}:${safePath}`;
}

export function apiTimingKey(hour: string, procedureId: string): string {
	return `${API_TIMINGS_KEY_PREFIX}:calls:${hour}:${procedureId}`;
}

export function apiTimingIndexKey(hour: string): string {
	return `${API_TIMINGS_KEY_PREFIX}:procedures:${hour}`;
}

export function apiTimingBucketIndex(durationMs: number): number {
	const index = API_TIMING_BUCKET_BOUNDS_MS.findIndex(
		(bound) => durationMs <= bound,
	);
	return index === -1 ? API_TIMING_BUCKET_BOUNDS_MS.length : index;
}

export function apiTimingBucketField(bucketIndex: number): string {
	const bound = API_TIMING_BUCKET_BOUNDS_MS[bucketIndex];
	return bound === undefined ? "le:inf" : `le:${bound}`;
}

function counter(value: unknown): number {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function parseApiTimingHash(
	hash: Record<string, unknown> | null | undefined,
): ApiTimingCounters {
	const fields = hash ?? {};
	return {
		count: counter(fields[API_TIMING_FIELDS.count]),
		clientErrors: counter(fields[API_TIMING_FIELDS.clientError]),
		serverErrors: counter(fields[API_TIMING_FIELDS.serverError]),
		durationMsSum: counter(fields[API_TIMING_FIELDS.durationMsSum]),
		buckets: Array.from({ length: API_TIMING_BUCKET_COUNT }, (_, index) =>
			counter(fields[apiTimingBucketField(index)]),
		),
	};
}

export function sumApiTimingCounters(
	all: readonly ApiTimingCounters[],
): ApiTimingCounters {
	const total = parseApiTimingHash(null);
	for (const counters of all) {
		total.count += counters.count;
		total.clientErrors += counters.clientErrors;
		total.serverErrors += counters.serverErrors;
		total.durationMsSum += counters.durationMsSum;
		total.buckets = total.buckets.map(
			(bucket, index) => bucket + (counters.buckets[index] ?? 0),
		);
	}
	return total;
}

function percentile(buckets: readonly number[], fraction: number): number {
	const total = buckets.reduce((sum, bucket) => sum + bucket, 0);
	const rank = fraction * total;
	let below = 0;
	let lower = 0;
	for (const [index, upper] of API_TIMING_BUCKET_BOUNDS_MS.entries()) {
		const inBucket = buckets[index] ?? 0;
		if (inBucket > 0 && below + inBucket >= rank) {
			return lower + ((upper - lower) * (rank - below)) / inBucket;
		}
		below += inBucket;
		lower = upper;
	}
	return lower;
}

export function apiTimingPercentiles(
	buckets: readonly number[],
): ApiTimingPercentiles | null {
	if (!buckets.some((bucket) => bucket > 0)) return null;
	return {
		p50: percentile(buckets, 0.5),
		p95: percentile(buckets, 0.95),
		p99: percentile(buckets, 0.99),
	};
}
