import * as Sentry from "@sentry/core";
import { SANDBOX_TELEMETRY_KEYS } from "@superset/shared/sandbox/contract";

export type ControlEvent =
	| "workspace.failed"
	| "boot.refused"
	| "boot.authorized"
	| "boot.released"
	| "meter.cap_reached"
	| "meter.cap_stopped"
	| "workspace.asleep"
	| "workspace.awake"
	| "wake.failed"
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
	};
}

export function logControl(
	event: ControlEvent,
	scope: ControlScope | BuildScope,
	attributes: Record<string, string | number | boolean> = {},
	level: "info" | "warn" | "error" = "info",
): void {
	Sentry.logger[level](event, {
		"log.source": "control",
		...controlTags(scope),
		...attributes,
	});
}
