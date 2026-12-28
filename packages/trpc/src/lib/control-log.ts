import { AxiomWithoutBatching } from "@axiomhq/js";
import * as Sentry from "@sentry/core";
import { SANDBOX_TELEMETRY_KEYS } from "@superset/shared/sandbox/contract";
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
const AXIOM_LOGS_DATASET = "hosts";
/** Our organization may ingest only through its edge deployment. */
const AXIOM_EDGE = "us-east-1.aws.edge.axiom.co";

/** One control line under the field names an OTLP log record gets in Axiom, which a box's lines have. */
export function controlLogEvent(line: {
	event: ControlEvent;
	level: ControlLevel;
	fields: Record<string, string | number | boolean>;
	environment: string;
	at: Date;
	traceId?: string;
}): Record<string, string | number | boolean> {
	return {
		_time: line.at.toISOString(),
		body: line.event,
		severity: line.level,
		severity_text: line.level,
		severity_number: SEVERITY[line.level],
		"service.name": "api",
		"resource.deployment.environment": line.environment,
		...(line.traceId && { trace_id: line.traceId }),
		...Object.fromEntries(
			Object.entries(line.fields).map(([key, value]) => [
				`attributes.${key}`,
				value,
			]),
		),
	};
}

let axiom: { token: string; client: AxiomWithoutBatching } | null = null;

function axiomFor(token: string): AxiomWithoutBatching {
	if (axiom?.token !== token) {
		axiom = {
			token,
			client: new AxiomWithoutBatching({
				token,
				edge: AXIOM_EDGE,
				fetch: ((input, init) =>
					fetch(input, {
						...init,
						signal: AbortSignal.timeout(5_000),
					})) as typeof fetch,
			}),
		};
	}
	return axiom.client;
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
	const ingestToken = env.AXIOM_INGEST_TOKEN;
	if (env.VERCEL_ENV !== "production" || !ingestToken) return;
	waitUntil(
		axiomFor(ingestToken)
			.ingest(
				AXIOM_LOGS_DATASET,
				controlLogEvent({
					event,
					level,
					fields,
					environment: env.VERCEL_ENV,
					at: new Date(),
					traceId: Sentry.getActiveSpan()?.spanContext().traceId,
				}),
			)
			.then((status) => {
				if (status.failed > 0) throw new Error("Axiom refused the line");
			})
			.catch((error: unknown) => {
				console.warn(
					`[control-log] ${event} not sent:`,
					error instanceof Error ? error.message : error,
				);
			}),
	);
}
