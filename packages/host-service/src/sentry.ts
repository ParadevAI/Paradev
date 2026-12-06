import { makeMultiplexedTransport } from "@sentry/core";
import * as Sentry from "@sentry/node";
import { isTelemetryEnabled } from "@superset/agent-setup/telemetry";
import type { BuiltinAgentId } from "@superset/shared/agent-catalog";
import { SANDBOX_TELEMETRY_KEYS } from "@superset/shared/sandbox/contract";
import { isSazabiEnvelope } from "@superset/shared/sazabi-envelope";
import { gateSentryTransport } from "@superset/shared/sentry-gate";
import { createSentryEventThrottle } from "@superset/shared/sentry-throttle";
import { z } from "zod";
import { HOST_SERVICE_VERSION } from "./install-source";
import { createBoxLogFilter } from "./runtime/box-log-filter";
import { getManagedEnv } from "./runtime/sandbox-managed-env";
import {
	createSazabiLogs,
	otlpHttpLogExporter,
	type SazabiLogs,
} from "./runtime/sazabi-logs";
import type { TerminalAgentEndReason } from "./terminal-agents/types";

let initialized = false;
let sazabiLogs: SazabiLogs | null = null;

const sentryEnvSchema = z.object({
	HOST_SERVICE_SENTRY_DSN: z.string().min(1),
	HOST_SERVICE_SAZABI_SENTRY_DSN: z.string().url(),
	HOST_SERVICE_SAZABI_OTLP_URL: z.string().url(),
});

// Shared across the process: the point is to notice a repeat, which needs one
// instance rather than one per call.
const throttleRepeats = createSentryEventThrottle();

/** Whether this host sends box logs: a cloud box whose organization has `sandbox-box-logs`. */
export function boxLogsEnabled(env = process.env): boolean {
	return (
		env.SUPERSET_HOST_RUN_MODE === "sandbox" &&
		env.SUPERSET_SANDBOX_BOX_LOGS === "1"
	);
}

export function initSentry(options: { organizationId?: string }): void {
	if (initialized) return;
	const sentryOptions = hostSentryOptions(process.env, options.organizationId);
	if (!sentryOptions) return;
	Sentry.init(sentryOptions);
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
		image_tag: env.SUPERSET_SANDBOX_IMAGE_TAG,
		provider: env.SUPERSET_SANDBOX_PROVIDER,
	};
	return {
		dsn: parsed.HOST_SERVICE_SENTRY_DSN,
		sazabiDsn: parsed.HOST_SERVICE_SAZABI_SENTRY_DSN,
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
	const { dsn, sazabiDsn, otlpUrl, tags, attributes, boxLogs } = telemetry;
	const otlpHost = new URL(otlpUrl).host;
	return {
		dsn,
		// Explicit: from SDK 10.71 logs are on unless this says otherwise.
		enableLogs: boxLogs,
		// The bundle inlines every package these hooks would patch.
		registerEsmLoaderHooks: false,
		beforeSendLog: boxLogs
			? createBoxLogFilter({
					secrets: () => [
						...Object.values(getManagedEnv()),
						env.HOST_SERVICE_SECRET ?? "",
						dsn,
						sazabiDsn,
						otlpUrl,
						otlpHost,
					],
					reportDropped: (dropped, windowStartedAt) =>
						logBoxEvent(
							"box.logs.dropped",
							{
								"box.logs.dropped": dropped,
								"box.logs.window_started_at": windowStartedAt,
							},
							"warn",
						),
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
		transport: gateSentryTransport(
			makeMultiplexedTransport(Sentry.makeNodeTransport, ({ envelope }) =>
				isSazabiEnvelope(envelope) ? [dsn, sazabiDsn] : [dsn],
			),
			() => isTelemetryEnabled({ env }),
		),
		// safety.ts keeps the process alive through uncaught exceptions; Sentry
		// must capture them without re-introducing the exit.
		integrations: [
			Sentry.onUncaughtExceptionIntegration({
				exitEvenIfOtherHandlersAreRegistered: false,
			}),
			...(boxLogs
				? [
						Sentry.consoleLoggingIntegration({
							levels: ["log", "info", "warn", "error"],
						}),
					]
				: []),
		],
		initialScope: { tags, attributes },
	};
}

type BoxAgentId = BuiltinAgentId | "custom";

interface BoxEventAttributes {
	"agent.ended": {
		"agent.id": BoxAgentId;
		"agent.end_reason": TerminalAgentEndReason;
		ms: number;
	};
	"boot.phase": {
		"log.source": "boot";
		"boot.phase": string;
		"boot.at": number;
		"boot.ms": number;
	};
	"box.reaped": {
		"log.source": "memguard";
		"reap.class": "box" | "session" | "other";
		"reap.rss_mb": number;
		"memory.available_mb": number;
		"memory.floor_mb": number;
		"memory.limit_mb": number;
	};
	"box.memory_low": {
		"log.source": "memguard";
		"memory.available_mb": number;
		"memory.floor_mb": number;
		"memory.limit_mb": number;
	};
	"agents.boot_resume": {
		"resume.candidates": number;
		"resume.resumed": number;
		"resume.over_limit": number;
		"resume.outside_window": number;
		"resume.without_session": number;
	};
	"hook.finished": { "hook.exit": number | NodeJS.Signals; ms: number };
	"box.logs.dropped": {
		"box.logs.dropped": number;
		"box.logs.window_started_at": number;
	};
}

/** One of our own events, typed so its attributes stay counts and ids. */
export function logBoxEvent<E extends keyof BoxEventAttributes>(
	event: E,
	attributes: BoxEventAttributes[E],
	level: "info" | "warn" = "info",
): void {
	Sentry.logger[level](event, { ...attributes, "box.event": true });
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
