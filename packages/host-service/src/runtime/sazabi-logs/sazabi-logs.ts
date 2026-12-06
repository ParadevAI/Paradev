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
import type { Log } from "@sentry/node";

const SEVERITY: Record<Log["level"], SeverityNumber> = {
	trace: SeverityNumber.TRACE,
	debug: SeverityNumber.DEBUG,
	info: SeverityNumber.INFO,
	warn: SeverityNumber.WARN,
	error: SeverityNumber.ERROR,
	fatal: SeverityNumber.FATAL,
};

const EXPORT_TIMEOUT_MS = 5_000;

export interface SazabiLogs {
	emit: (log: Log) => void;
	/** Resolves within `timeoutMs` whatever the intake does. */
	flush: (timeoutMs: number) => Promise<void>;
}

/**
 * OTLP/HTTP JSON to `<url>/v1/logs`. Built from the exporter's parts, not
 * `OTLPLogExporter`: that one merges `OTEL_EXPORTER_OTLP_*` from the process
 * env, and a desktop host inherits the user's shell, headers included.
 */
export function otlpHttpLogExporter(
	url: string,
	timeoutMillis = EXPORT_TIMEOUT_MS,
): LogRecordExporter {
	return new OTLPExporterBase(
		createOtlpHttpExportDelegate(
			{
				url: new URL("v1/logs", url.endsWith("/") ? url : `${url}/`).href,
				headers: async () => ({ "Content-Type": "application/json" }),
				agentFactory: httpAgentFactoryFromOptions({ keepAlive: true }),
				timeoutMillis,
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

function gated(
	exporter: LogRecordExporter,
	enabled: () => boolean,
): LogRecordExporter {
	return {
		export: (records: ReadableLogRecord[], done: (r: ExportResult) => void) => {
			if (!enabled()) {
				done({ code: ExportResultCode.SUCCESS });
				return;
			}
			exporter.export(records, done);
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

function anyValueMap(...sources: Record<string, unknown>[]): AnyValueMap {
	const map: AnyValueMap = {};
	for (const source of sources) {
		for (const [key, raw] of Object.entries(source)) {
			const value = anyValue(raw);
			if (value !== undefined) map[key] = value;
		}
	}
	return map;
}

/**
 * Sentry's logs, after its `beforeSendLog`, as OTLP log records. Batched in a
 * bounded queue that drops when full; `enabled` is read at export, as the
 * Sentry transport gate does.
 */
export function createSazabiLogs(options: {
	exporter: LogRecordExporter;
	resource: Record<string, string | undefined>;
	attributes: Record<string, unknown>;
	enabled: () => boolean;
	now?: () => number;
}): SazabiLogs {
	const { attributes, enabled, now = Date.now } = options;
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
				exporter: gated(options.exporter, enabled),
				maxQueueSize: 1_000,
				maxExportBatchSize: 200,
				scheduledDelayMillis: 5_000,
				exportTimeoutMillis: EXPORT_TIMEOUT_MS,
			}),
		],
	});
	const logger = provider.getLogger("host-service");
	return {
		emit: (log) => {
			logger.emit({
				timestamp: now(),
				severityNumber: log.severityNumber ?? SEVERITY[log.level],
				severityText: log.level,
				body: String(log.message),
				attributes: anyValueMap(attributes, log.attributes ?? {}),
			});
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
