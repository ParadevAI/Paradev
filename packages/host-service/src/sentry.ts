import * as Sentry from "@sentry/node";
import { isTelemetryEnabled } from "@superset/agent-setup/telemetry";
import { SANDBOX_TELEMETRY_KEYS } from "@superset/shared/sandbox/contract";
import {
	LOG_INTAKE_URL,
	SANDBOX_API_CREDENTIAL_HEADER,
} from "@superset/shared/sandbox/gate";
import { gateSentryTransport } from "@superset/shared/sentry-gate";
import { createSentryEventThrottle } from "@superset/shared/sentry-throttle";
import { z } from "zod";
import { HOST_SERVICE_VERSION } from "./install-source";
import {
	type BoxLogs,
	createBoxLogs,
	flushBoxLogs,
	otlpHttpLogExporter,
	startBoxLogs,
} from "./runtime/box-logs";
import { getManagedEnv } from "./runtime/sandbox-managed-env";

let initialized = false;

const sentryEnvSchema = z.object({
	HOST_SERVICE_SENTRY_DSN: z.string().min(1),
});

// Shared across the process: the point is to notice a repeat, which needs one
// instance rather than one per call.
const throttleRepeats = createSentryEventThrottle();

const LOG_INTAKE_HOST = new URL(LOG_INTAKE_URL).host;

export function initSentry(options: { organizationId?: string }): void {
	if (initialized) return;
	const logs = hostBoxLogs(process.env, options.organizationId);
	if (logs) startBoxLogs(logs);
	const sentryOptions = hostSentryOptions(process.env, options.organizationId);
	if (!sentryOptions) return;
	Sentry.init(sentryOptions);
	initialized = true;
}

function hostIdentity(
	env: NodeJS.ProcessEnv,
	organizationId: string | undefined,
) {
	return {
		[SANDBOX_TELEMETRY_KEYS.organizationId]: organizationId,
		run_mode: env.SUPERSET_HOST_RUN_MODE,
		[SANDBOX_TELEMETRY_KEYS.cloudWorkspaceId]:
			env.SUPERSET_SANDBOX_WORKSPACE_ID,
		[SANDBOX_TELEMETRY_KEYS.bootId]: env.SUPERSET_SANDBOX_BOOT_ID,
		image_tag: env.SUPERSET_SANDBOX_IMAGE_TAG,
		provider: env.SUPERSET_SANDBOX_PROVIDER,
	};
}

function hostRelease(env: NodeJS.ProcessEnv): string {
	return env.HOST_SERVICE_SENTRY_RELEASE ?? HOST_SERVICE_VERSION;
}

/** What a box presents to the log intake: `<workspaceId>.<host secret>`. */
export function boxLogCredential(env: NodeJS.ProcessEnv): string | null {
	const workspaceId = env.SUPERSET_SANDBOX_WORKSPACE_ID;
	const hostSecret = env.HOST_SERVICE_SECRET;
	return workspaceId && hostSecret ? `${workspaceId}.${hostSecret}` : null;
}

function boxLogSecrets(env: NodeJS.ProcessEnv, credential: string) {
	return () => [
		...Object.values(getManagedEnv()),
		env.HOST_SERVICE_SECRET ?? "",
		credential,
		env.HOST_SERVICE_SENTRY_DSN ?? "",
		env.HOST_SERVICE_SAZABI_OTLP_URL ?? "",
	];
}

/** The log lines of a cloud box, to the log intake. Only a box sends, and only with telemetry on. */
export function hostBoxLogs(
	env: NodeJS.ProcessEnv,
	organizationId: string | undefined,
	exporter = otlpHttpLogExporter,
): BoxLogs | null {
	if (env.SUPERSET_HOST_RUN_MODE !== "sandbox") return null;
	if (!isTelemetryEnabled({ env })) return null;
	const credential = boxLogCredential(env);
	if (!credential) return null;
	return createBoxLogs({
		exporter: exporter(LOG_INTAKE_URL, {
			headers: { [SANDBOX_API_CREDENTIAL_HEADER]: credential },
		}),
		resource: {
			"service.name": "host-service",
			"service.version": hostRelease(env),
			"deployment.environment.name": env.HOST_SERVICE_SENTRY_ENVIRONMENT,
			...hostIdentity(env, organizationId),
		},
		secrets: boxLogSecrets(env, credential),
		enabled: () => isTelemetryEnabled({ env }),
	});
}

export function hostSentryOptions(
	env: NodeJS.ProcessEnv,
	organizationId: string | undefined,
): Sentry.NodeOptions | null {
	if (!env.HOST_SERVICE_SENTRY_DSN) return null;
	const parsed = sentryEnvSchema.parse(env);
	if (!isTelemetryEnabled({ env })) return null;
	const tags = {
		service: "host-service",
		...hostIdentity(env, organizationId),
	};
	return {
		dsn: parsed.HOST_SERVICE_SENTRY_DSN,
		// Explicit: from SDK 10.71 logs are on unless this says otherwise.
		enableLogs: false,
		// The bundle inlines every package these hooks would patch.
		registerEsmLoaderHooks: false,
		release: hostRelease(env),
		environment: env.HOST_SERVICE_SENTRY_ENVIRONMENT,
		// A host that fails once usually fails in a loop: git.getStatus alone
		// sent 135k copies of one `spawn EBADF` from seven machines last month.
		beforeSend: (event) =>
			isTelemetryEnabled({ env }) ? throttleRepeats(event) : null,
		// A request to the log intake carries the box's credential.
		beforeBreadcrumb: (breadcrumb) =>
			String(breadcrumb.data?.url ?? "").includes(LOG_INTAKE_HOST)
				? null
				: breadcrumb,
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
		initialScope: { tags },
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
	if (initialized) Sentry.captureException(error);
	try {
		await Promise.all([
			initialized ? Sentry.flush(2_000) : undefined,
			flushBoxLogs(2_000),
		]);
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
