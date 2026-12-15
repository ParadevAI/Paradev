import { format } from "node:util";
import type { AnyValue, AnyValueMap } from "@opentelemetry/api-logs";
import { SeverityNumber } from "@opentelemetry/api-logs";
import { type ExportResult, ExportResultCode } from "@opentelemetry/core";
import { OTLPExporterBase } from "@opentelemetry/otlp-exporter-base";
import {
	createOtlpHttpExportDelegate,
	httpAgentFactoryFromOptions,
} from "@opentelemetry/otlp-exporter-base/node-http";
import {
	JsonLogsSerializer,
	LogsExporterMetricsHelper,
} from "@opentelemetry/otlp-transformer";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
	BatchLogRecordProcessor,
	LoggerProvider,
	type LogRecordExporter,
	type ReadableLogRecord,
} from "@opentelemetry/sdk-logs";
import { createBoxLogScrub, sendableLogArgument } from "../box-log-scrub";

export type BoxLogLevel = "info" | "warn" | "error";

export type BoxLogEmit = (
	level: BoxLogLevel,
	message: string,
	attributes?: Record<string, unknown>,
	at?: number,
) => void;

export interface BoxLogs {
	emit: BoxLogEmit;
	/** Resolves within `timeoutMs` whatever the intake does. */
	flush: (timeoutMs: number) => Promise<void>;
}

const SEVERITY: Record<BoxLogLevel, SeverityNumber> = {
	info: SeverityNumber.INFO,
	warn: SeverityNumber.WARN,
	error: SeverityNumber.ERROR,
};

const EXPORT_TIMEOUT_MS = 5_000;
const LINES_PER_HOUR = 1_000;
const LINE_BYTES = 2_048;
const HOUR_MS = 60 * 60_000;
/** The intake refuses a body over 256 KB; the rest is room for the resource and the JSON keys. */
export const BOX_LOG_REQUEST_BYTES = 192_000;
const RECORD_OVERHEAD_BYTES = 256;
const ATTRIBUTE_OVERHEAD_BYTES = 48;

/**
 * OTLP/HTTP JSON to `<url>/v1/logs`. Built from the exporter's parts, not
 * `OTLPLogExporter`: that one merges `OTEL_EXPORTER_OTLP_*` from the process
 * env, and a box inherits what the customer's environment sets.
 */
export function otlpHttpLogExporter(
	url: string,
	options: { headers?: Record<string, string>; timeoutMillis?: number } = {},
): LogRecordExporter {
	return new OTLPExporterBase(
		createOtlpHttpExportDelegate(
			{
				url: new URL("v1/logs", url.endsWith("/") ? url : `${url}/`).href,
				headers: async () => ({
					...options.headers,
					"Content-Type": "application/json",
				}),
				agentFactory: httpAgentFactoryFromOptions({ keepAlive: true }),
				timeoutMillis: options.timeoutMillis ?? EXPORT_TIMEOUT_MS,
				concurrencyLimit: 2,
				compression: "none",
			},
			JsonLogsSerializer,
			"otlp_http_log_exporter",
			LogsExporterMetricsHelper,
			undefined,
		),
	);
}

function recordBytes(record: ReadableLogRecord): number {
	let bytes =
		RECORD_OVERHEAD_BYTES +
		Buffer.byteLength(JSON.stringify(record.body ?? ""));
	for (const [key, value] of Object.entries(record.attributes)) {
		bytes +=
			ATTRIBUTE_OVERHEAD_BYTES +
			Buffer.byteLength(key) +
			Buffer.byteLength(JSON.stringify(value) ?? "");
	}
	return bytes;
}

/** Records in send order, cut so that no group is over `maxBytes`; a record alone over it is a group by itself. */
export function groupByBytes(
	records: ReadableLogRecord[],
	maxBytes: number,
): ReadableLogRecord[][] {
	const groups: ReadableLogRecord[][] = [];
	let group: ReadableLogRecord[] = [];
	let size = 0;
	for (const record of records) {
		const bytes = recordBytes(record);
		if (group.length > 0 && size + bytes > maxBytes) {
			groups.push(group);
			group = [];
			size = 0;
		}
		group.push(record);
		size += bytes;
	}
	if (group.length > 0) groups.push(group);
	return groups;
}

function intakeExporter(
	exporter: LogRecordExporter,
	enabled: () => boolean,
	maxBytes: number,
): LogRecordExporter {
	return {
		export: (records, done: (result: ExportResult) => void) => {
			if (!enabled()) {
				done({ code: ExportResultCode.SUCCESS });
				return;
			}
			const groups = groupByBytes(records, maxBytes);
			const next = () => {
				const group = groups.shift();
				if (!group) {
					done({ code: ExportResultCode.SUCCESS });
					return;
				}
				exporter.export(group, (result) => {
					if (result.code === ExportResultCode.SUCCESS) next();
					else done(result);
				});
			};
			next();
		},
		shutdown: () => exporter.shutdown(),
		forceFlush: () => exporter.forceFlush?.() ?? Promise.resolve(),
	};
}

function anyValue(value: unknown): AnyValue | undefined {
	if (value === null || value === undefined) return undefined;
	if (
		typeof value === "string" ||
		typeof value === "number" ||
		typeof value === "boolean"
	) {
		return value;
	}
	try {
		return JSON.stringify(value);
	} catch {
		return String(value);
	}
}

function cut(text: string): string {
	const bytes = Buffer.from(text);
	if (bytes.length <= LINE_BYTES) return text;
	let end = LINE_BYTES;
	while (end > 0 && ((bytes[end] ?? 0) & 0xc0) === 0x80) end--;
	return bytes.subarray(0, end).toString();
}

/** At most `cap` lines an hour: "send", then one "capped", then "drop" until the hour turns. */
function hourlyBudget(cap: number, now: () => number) {
	let windowStartedAt = now();
	let used = 0;
	return (): "send" | "capped" | "drop" => {
		const at = now();
		if (at - windowStartedAt >= HOUR_MS) {
			windowStartedAt = at;
			used = 0;
		}
		used++;
		if (used <= cap) return "send";
		return used === cap + 1 ? "capped" : "drop";
	};
}

/**
 * A box's log lines as OTLP records: every value redacted and cut, at most
 * `linesPerHour` info lines and as many warn and error lines an hour, so a
 * noisy loop cannot use up the budget of the errors. Batched in a bounded
 * queue that drops when full; `enabled` is read at export.
 */
export function createBoxLogs(options: {
	exporter: LogRecordExporter;
	resource: Record<string, string | undefined>;
	secrets: () => readonly string[];
	enabled: () => boolean;
	linesPerHour?: number;
	maxRequestBytes?: number;
	now?: () => number;
}): BoxLogs {
	const {
		secrets,
		enabled,
		linesPerHour = LINES_PER_HOUR,
		maxRequestBytes = BOX_LOG_REQUEST_BYTES,
		now = Date.now,
	} = options;
	const provider = new LoggerProvider({
		resource: resourceFromAttributes(
			Object.fromEntries(
				Object.entries(options.resource).filter(
					(entry): entry is [string, string] => entry[1] !== undefined,
				),
			),
		),
		processors: [
			new BatchLogRecordProcessor({
				exporter: intakeExporter(options.exporter, enabled, maxRequestBytes),
				maxQueueSize: 1_000,
				maxExportBatchSize: 64,
				scheduledDelayMillis: 5_000,
				exportTimeoutMillis: EXPORT_TIMEOUT_MS,
			}),
		],
	});
	const logger = provider.getLogger("host-service");
	const budgets = {
		info: hourlyBudget(linesPerHour, now),
		problem: hourlyBudget(linesPerHour, now),
	};
	const write = (
		level: BoxLogLevel,
		body: string,
		attributes: AnyValueMap,
		at = now(),
	) => {
		logger.emit({
			timestamp: at,
			severityNumber: SEVERITY[level],
			severityText: level,
			body,
			attributes: { "log.source": "host-service", ...attributes },
		});
	};
	return {
		emit: (level, message, attributes = {}, at) => {
			const budget = level === "info" ? "info" : "problem";
			const verdict = budgets[budget]();
			if (verdict === "drop") return;
			if (verdict === "capped") {
				write("warn", "box.logs.capped", {
					"box.logs.cap": linesPerHour,
					"box.logs.budget": budget,
				});
				return;
			}
			const scrub = createBoxLogScrub(secrets());
			// The redactor is quadratic on long word runs. Twice the kept length
			// still holds a whole secret that starts inside the kept part.
			const sendable = (text: string) =>
				cut(scrub(text.slice(0, 2 * LINE_BYTES)));
			const values: AnyValueMap = {};
			for (const [key, raw] of Object.entries(attributes)) {
				const value = anyValue(raw);
				if (value !== undefined) {
					values[key] = typeof value === "string" ? sendable(value) : value;
				}
			}
			write(level, sendable(message), values, at);
		},
		flush: async (timeoutMs) => {
			let timer: ReturnType<typeof setTimeout> | undefined;
			await Promise.race([
				provider.forceFlush().catch(() => {}),
				new Promise<void>((resolve) => {
					timer = setTimeout(resolve, timeoutMs);
					timer.unref?.();
				}),
			]);
			clearTimeout(timer);
		},
	};
}

const CAPTURED_METHODS = ["log", "info", "warn", "error"] as const;

/**
 * Sends each console line as a box log line. The local console gets the line
 * as written; the box log gets it with every error reduced.
 */
export function captureConsoleAsBoxLogs(
	emit: BoxLogEmit,
	target: Pick<Console, (typeof CAPTURED_METHODS)[number]> = console,
): void {
	let sending = false;
	for (const method of CAPTURED_METHODS) {
		const original = target[method].bind(target);
		const level: BoxLogLevel =
			method === "warn" || method === "error" ? method : "info";
		target[method] = (...args: unknown[]) => {
			original(...args);
			if (sending) return;
			sending = true;
			try {
				emit(level, format(...args.map((arg) => sendableLogArgument(arg))));
			} catch (error) {
				original("[box-logs] could not send a line:", String(error));
			} finally {
				sending = false;
			}
		};
	}
}

let running: BoxLogs | null = null;

/** Makes `logs` the box log of this process and sends every console line to it. */
export function startBoxLogs(logs: BoxLogs): void {
	if (running) return;
	running = logs;
	captureConsoleAsBoxLogs(logs.emit);
	process.on("beforeExit", () => void logs.flush(2_000));
}

export function boxLogsRunning(): boolean {
	return running !== null;
}

/** One line to the box log; nothing on a host that does not send box logs. */
export const boxLog: BoxLogEmit = (level, message, attributes, at) => {
	running?.emit(level, message, attributes, at);
};

export async function flushBoxLogs(timeoutMs: number): Promise<void> {
	await running?.flush(timeoutMs);
}
