import { format } from "node:util";
import * as Sentry from "@sentry/node";
import { isTelemetryEnabled } from "@superset/agent-setup/telemetry";
import { SANDBOX_TELEMETRY_KEYS } from "@superset/shared/sandbox/contract";
import { gateSentryTransport } from "@superset/shared/sentry-gate";
import { createSentryEventThrottle } from "@superset/shared/sentry-throttle";
import { z } from "zod";
import { HOST_SERVICE_VERSION } from "./install-source";
import {
	createBoxLogScrub,
	sendableLogArgument,
} from "./runtime/box-log-scrub";
import { getManagedEnv } from "./runtime/sandbox-managed-env";
import {
	createSazabiLogs,
	otlpHttpLogExporter,
	type SazabiLogs,
} from "./runtime/sazabi-logs";

let initialized = false;
let sazabiLogs: SazabiLogs | null = null;

const sentryEnvSchema = z.object({
	HOST_SERVICE_SENTRY_DSN: z.string().min(1),
	HOST_SERVICE_SAZABI_OTLP_URL: z.string().url(),
});

// Shared across the process: the point is to notice a repeat, which needs one
// instance rather than one per call.
const throttleRepeats = createSentryEventThrottle();

const BOX_LOG_LINES_PER_HOUR = 1_000;
const BOX_LOG_LINE_BYTES = 2_048;
const HOUR_MS = 60 * 60_000;

function cut(text: string): string {
	const bytes = Buffer.from(text);
	if (bytes.length <= BOX_LOG_LINE_BYTES) return text;
	let end = BOX_LOG_LINE_BYTES;
	while (end > 0 && ((bytes[end] ?? 0) & 0xc0) === 0x80) end--;
	return bytes.subarray(0, end).toString();
}

const LEADING_TAG = /^\[([^\]\n]{1,80})\]/;
const FIRST_STACK_FRAME = /\n[ \t]+at \S/;

/**
 * A console line split for search: the leading `[tag]` as `log.component`,
 * and the stack frames as `exception.stacktrace`. The message keeps the tag
 * and the error's first line.
 */
export function structureBoxLogLine(message: string): {
	message: string;
	attributes: Record<string, string>;
} {
	const attributes: Record<string, string> = {};
	const component = LEADING_TAG.exec(message)?.[1];
	if (component) attributes["log.component"] = component;
	const frames = FIRST_STACK_FRAME.exec(message);
	if (!frames) return { message, attributes };
	attributes["exception.stacktrace"] = message.slice(frames.index + 1);
	return { message: message.slice(0, frames.index), attributes };
}

/**
 * The `beforeSendLog` of a box: every line redacted and cut, at most
 * `cap` an hour. The line past the cap becomes `box.logs.capped`.
 */
export function boxLogSend(options: {
	secrets: () => readonly string[];
	cap?: number;
	now?: () => number;
}): (log: Sentry.Log) => Sentry.Log | null {
	const { secrets, cap = BOX_LOG_LINES_PER_HOUR, now = Date.now } = options;
	let windowStartedAt = now();
	let sent = 0;
	return (log) => {
		const at = now();
		if (at - windowStartedAt >= HOUR_MS) {
			windowStartedAt = at;
			sent = 0;
		}
		sent++;
		if (sent > cap + 1) return null;
		if (sent === cap + 1) {
			return {
				level: "warn",
				message: "box.logs.capped",
				attributes: { ...log.attributes, "box.logs.cap": cap },
			};
		}
		const scrub = createBoxLogScrub(secrets());
		// The redactor is quadratic on long word runs. Twice the kept length
		// still holds a whole secret that starts inside the kept part.
		const sendable = (text: string) =>
			cut(scrub(text.slice(0, 2 * BOX_LOG_LINE_BYTES)));
		const line = structureBoxLogLine(String(log.message));
		return {
			...log,
			message: sendable(line.message),
			attributes: Object.fromEntries(
				Object.entries({ ...log.attributes, ...line.attributes }).map(
					([key, value]) => [
						key,
						typeof value === "string" ? sendable(value) : value,
					],
				),
			),
		};
	};
}

/** Whether this host sends box logs: a cloud box whose organization has `sandbox-box-logs`. */
export function boxLogsEnabled(env = process.env): boolean {
	return (
		env.SUPERSET_HOST_RUN_MODE === "sandbox" &&
		env.SUPERSET_SANDBOX_BOX_LOGS === "1"
	);
}

const CAPTURED_METHODS = ["log", "info", "warn", "error"] as const;

/**
 * Sends each console line of a box as a Sentry log. The local console gets
 * the line as written; Sentry gets it with every error reduced, then
 * `beforeSendLog` redacts and cuts it.
 */
export function captureConsoleAsBoxLogs(
	target: Pick<Console, (typeof CAPTURED_METHODS)[number]> = console,
	logger: Pick<typeof Sentry.logger, "info" | "warn" | "error"> = Sentry.logger,
): void {
	let sending = false;
	for (const method of CAPTURED_METHODS) {
		const original = target[method].bind(target);
		const level =
			method === "warn" || method === "error" ? method : ("info" as const);
		target[method] = (...args: unknown[]) => {
			original(...args);
			if (sending) return;
			sending = true;
			try {
				logger[level](format(...args.map((arg) => sendableLogArgument(arg))), {
					"sentry.origin": "auto.log.console",
				});
			} catch (error) {
				original("[box-logs] could not send a line:", String(error));
			} finally {
				sending = false;
			}
		};
	}
}

export function initSentry(options: { organizationId?: string }): void {
	if (initialized) return;
	const sentryOptions = hostSentryOptions(process.env, options.organizationId);
	if (!sentryOptions) return;
	Sentry.init(sentryOptions);
	if (sentryOptions.enableLogs) captureConsoleAsBoxLogs();
	const logs = hostSazabiLogs(process.env, options.organizationId);
	if (logs) {
		Sentry.getClient()?.on("afterCaptureLog", logs.emit);
		process.on("beforeExit", () => void logs.flush(2_000));
	}
	sazabiLogs = logs;
	initialized = true;
}

function hostTelemetry(
	env: NodeJS.ProcessEnv,
	organizationId: string | undefined,
) {
	if (!env.HOST_SERVICE_SENTRY_DSN) return null;
	const parsed = sentryEnvSchema.parse(env);
	if (!isTelemetryEnabled({ env })) return null;
	const tags = {
		service: "host-service",
		[SANDBOX_TELEMETRY_KEYS.organizationId]: organizationId,
		run_mode: env.SUPERSET_HOST_RUN_MODE,
		[SANDBOX_TELEMETRY_KEYS.cloudWorkspaceId]:
			env.SUPERSET_SANDBOX_WORKSPACE_ID,
		[SANDBOX_TELEMETRY_KEYS.bootId]: env.SUPERSET_SANDBOX_BOOT_ID,
		image_tag: env.SUPERSET_SANDBOX_IMAGE_TAG,
		provider: env.SUPERSET_SANDBOX_PROVIDER,
	};
	return {
		dsn: parsed.HOST_SERVICE_SENTRY_DSN,
		otlpUrl: parsed.HOST_SERVICE_SAZABI_OTLP_URL,
		tags,
		attributes: { ...tags, "log.source": "host-service" },
		boxLogs: boxLogsEnabled(env),
	};
}

/** The box log lines Sentry keeps, also sent to Sazabi over OTLP. */
export function hostSazabiLogs(
	env: NodeJS.ProcessEnv,
	organizationId: string | undefined,
	exporter = otlpHttpLogExporter,
): SazabiLogs | null {
	const telemetry = hostTelemetry(env, organizationId);
	if (!telemetry?.boxLogs) return null;
	return createSazabiLogs({
		exporter: exporter(telemetry.otlpUrl),
		resource: {
			"service.name": "host-service",
			"service.version":
				env.HOST_SERVICE_SENTRY_RELEASE ?? HOST_SERVICE_VERSION,
			"deployment.environment.name": env.HOST_SERVICE_SENTRY_ENVIRONMENT,
			run_mode: env.SUPERSET_HOST_RUN_MODE,
		},
		attributes: telemetry.attributes,
		enabled: () => isTelemetryEnabled({ env }),
	});
}

export function hostSentryOptions(
	env: NodeJS.ProcessEnv,
	organizationId: string | undefined,
): Sentry.NodeOptions | null {
	const telemetry = hostTelemetry(env, organizationId);
	if (!telemetry) return null;
	const { dsn, otlpUrl, tags, attributes, boxLogs } = telemetry;
	const otlpHost = new URL(otlpUrl).host;
	return {
		dsn,
		// Explicit: from SDK 10.71 logs are on unless this says otherwise.
		enableLogs: boxLogs,
		// The bundle inlines every package these hooks would patch.
		registerEsmLoaderHooks: false,
		beforeSendLog: boxLogs
			? boxLogSend({
					secrets: () => [
						...Object.values(getManagedEnv()),
						env.HOST_SERVICE_SECRET ?? "",
						dsn,
						otlpUrl,
						otlpHost,
					],
				})
			: undefined,
		release: env.HOST_SERVICE_SENTRY_RELEASE,
		environment: env.HOST_SERVICE_SENTRY_ENVIRONMENT,
		// A host that fails once usually fails in a loop: git.getStatus alone
		// sent 135k copies of one `spawn EBADF` from seven machines last month.
		beforeSend: (event) =>
			isTelemetryEnabled({ env }) ? throttleRepeats(event) : null,
		// The intake host carries the Sazabi write key.
		beforeBreadcrumb: (breadcrumb) =>
			String(breadcrumb.data?.url ?? "").includes(otlpHost) ? null : breadcrumb,
		transport: gateSentryTransport(Sentry.makeNodeTransport, () =>
			isTelemetryEnabled({ env }),
		),
		// safety.ts keeps the process alive through uncaught exceptions; Sentry
		// must capture them without re-introducing the exit.
		integrations: [
			Sentry.onUncaughtExceptionIntegration({
				exitEvenIfOtherHandlersAreRegistered: false,
			}),
		],
		initialScope: { tags, attributes },
	};
}

/** A file a user attached that the agent did not get. */
export function reportAttachmentResolveFailure(error: unknown): void {
	if (!initialized) return;
	Sentry.captureException(error, { tags: { attachment_resolve: "failed" } });
}

/** A usage scan that crashed its worker, idle or not; the pool pauses after. */
export function reportUsageWorkerCrash(error: unknown): void {
	if (!initialized) return;
	Sentry.captureException(error, { tags: { usage_worker: "crashed" } });
}

export async function captureFatalStartupError(error: unknown): Promise<void> {
	if (!initialized) return;
	Sentry.captureException(error);
	try {
		await Promise.all([Sentry.flush(2_000), sazabiLogs?.flush(2_000)]);
	} catch {
		// Best-effort — the process is exiting either way.
	}
}

// One rescue event per reason per hour: the point is a countable field signal
// that a tunnel wedge occurred and was recovered, not a log firehose from a
// host stuck behind a captive portal all day.
const RESCUE_REPORT_INTERVAL_MS = 60 * 60_000;
const lastRescueReport = new Map<string, number>();

/**
 * Report that tunnel supervision rescued a connection that would previously
 * have wedged the host until a manual restart. Every one of these in the
 * field is a support ticket that didn't happen — and the count is how we
 * confirm the fix works outside the lab.
 */
export function reportTunnelRescue(
	reason: string,
	detail: Record<string, string | number>,
): void {
	if (!initialized) return;
	const now = Date.now();
	const last = lastRescueReport.get(reason) ?? 0;
	if (now - last < RESCUE_REPORT_INTERVAL_MS) return;
	lastRescueReport.set(reason, now);
	Sentry.captureMessage(`tunnel rescue: ${reason}`, {
		level: "warning",
		tags: { tunnel_rescue: reason },
		extra: detail,
	});
}
