import * as Sentry from "@sentry/core";
import { SANDBOX_TELEMETRY_KEYS } from "@superset/shared/sandbox/contract";
import { LOG_INTAKE_URL, logIntakeApiKey } from "@superset/shared/sandbox/gate";
import { waitUntil } from "@vercel/functions";
import { env } from "../env";

export type ControlEvent =
	| "workspace.failed"
	| "boot.refused"
	| "boot.authorized"
	| "boot.released"
	| "boot.stopped"
	| "meter.cap_reached"
	| "meter.cap_stopped"
	| "workspace.asleep"
	| "workspace.awake"
	| "workspace.kept_awake"
	| "wake.requested"
	| "wake.failed"
	| "wake.superseded"
	| "wake.completed"
	| "wake.crash_verdict"
	| "wake.box_moved"
	| "workspace.archived"
	| "archive.stopped"
	| "archive.deleted"
	| "build.started"
	| "build.command_finished"
	| "build.snapshot_taken"
	| "build.succeeded"
	| "build.failed"
	| "build.template_dropped"
	| "build.template_skipped";

export interface ControlScope {
	cloudWorkspaceId: string;
	organizationId: string;
	bootId?: string | null;
	/** The procedure or route that asked for the wake. */
	caller?: string;
}

export interface BuildScope {
	buildId: string;
	environmentId: string;
	organizationId: string;
}

export function controlTags(
	scope: ControlScope | BuildScope,
): Record<string, string> {
	if ("buildId" in scope) {
		return {
			[SANDBOX_TELEMETRY_KEYS.buildId]: scope.buildId,
			[SANDBOX_TELEMETRY_KEYS.environmentId]: scope.environmentId,
			[SANDBOX_TELEMETRY_KEYS.organizationId]: scope.organizationId,
		};
	}
	return {
		[SANDBOX_TELEMETRY_KEYS.cloudWorkspaceId]: scope.cloudWorkspaceId,
		[SANDBOX_TELEMETRY_KEYS.organizationId]: scope.organizationId,
		...(scope.bootId ? { [SANDBOX_TELEMETRY_KEYS.bootId]: scope.bootId } : {}),
		...(scope.caller ? { "wake.caller": scope.caller } : {}),
	};
}

type ControlLevel = "info" | "warn" | "error";

const SEVERITY: Record<ControlLevel, number> = { info: 9, warn: 13, error: 17 };

function otlpValue(value: string | number | boolean) {
	if (typeof value === "string") return { stringValue: value };
	if (typeof value === "boolean") return { boolValue: value };
	return Number.isInteger(value)
		? { intValue: String(value) }
		: { doubleValue: value };
}

/** One control line as an OTLP/HTTP JSON logs batch. */
export function controlLogBatch(line: {
	event: ControlEvent;
	level: ControlLevel;
	fields: Record<string, string | number | boolean>;
	environment: string;
	at: Date;
	traceId?: string;
}) {
	return {
		resourceLogs: [
			{
				resource: {
					attributes: [
						{ key: "service.name", value: { stringValue: "api" } },
						{
							key: "deployment.environment",
							value: { stringValue: line.environment },
						},
					],
				},
				scopeLogs: [
					{
						logRecords: [
							{
								timeUnixNano: `${line.at.getTime()}000000`,
								severityNumber: SEVERITY[line.level],
								severityText: line.level,
								body: { stringValue: line.event },
								attributes: Object.entries(line.fields).map(([key, value]) => ({
									key,
									value: otlpValue(value),
								})),
								...(line.traceId && { traceId: line.traceId }),
							},
						],
					},
				],
			},
		],
	};
}

async function sendControlLine(
	batch: ReturnType<typeof controlLogBatch>,
): Promise<void> {
	const response = await fetch(`${LOG_INTAKE_URL}/v1/logs`, {
		method: "POST",
		headers: {
			authorization: `Bearer ${await logIntakeApiKey(env.SANDBOX_GATE_SECRET)}`,
			"content-type": "application/json",
		},
		body: JSON.stringify(batch),
		signal: AbortSignal.timeout(5_000),
	});
	if (!response.ok) throw new Error(`log intake answered ${response.status}`);
}

export function logControl(
	event: ControlEvent,
	scope: ControlScope | BuildScope,
	attributes: Record<string, string | number | boolean> = {},
	level: ControlLevel = "info",
): void {
	const fields = {
		"log.source": "control",
		...controlTags(scope),
		...attributes,
	};
	Sentry.logger[level](event, fields);
	// Only a deployment sends: a test or a local API has no line worth keeping.
	if (env.VERCEL_ENV !== "production" && env.VERCEL_ENV !== "preview") return;
	waitUntil(
		sendControlLine(
			controlLogBatch({
				event,
				level,
				fields,
				environment: env.VERCEL_ENV,
				at: new Date(),
				traceId: Sentry.getActiveSpan()?.spanContext().traceId,
			}),
		).catch((error: unknown) => {
			console.warn(
				`[control-log] ${event} not sent:`,
				error instanceof Error ? error.message : error,
			);
		}),
	);
}
