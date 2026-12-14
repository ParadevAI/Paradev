import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import {
	BUILD_ERRORS,
	BUILD_LIMIT_MINUTES,
} from "@superset/shared/sandbox/build-errors";
import type { RouterOutputs } from "@superset/trpc";

export type EnvironmentBuild =
	RouterOutputs["environment"]["builds"]["builds"][number];

/** Anything a person started reads as Manual; only the daily job is Daily. */
export const BUILD_TRIGGER_LABELS: Record<
	EnvironmentBuild["trigger"],
	MessageDescriptor
> = {
	manual: msg({ message: "Manual" }),
	daily: msg({ message: "Daily" }),
	promote: msg({ message: "Manual" }),
	release: msg({ message: "Release" }),
};

export const BUILD_STATUS_LABELS: Record<
	EnvironmentBuild["status"],
	MessageDescriptor
> = {
	running: msg({ message: "Running" }),
	succeeded: msg({ message: "Success" }),
	failed: msg({ message: "Failure" }),
};

/** The fixed sentences a build fails with; any other error is command output, shown as it is. */
export const BUILD_ERROR_LABELS: Record<string, MessageDescriptor> = {
	[BUILD_ERRORS.stoppedUnexpectedly]: msg({
		message: "The build stopped unexpectedly",
	}),
	[BUILD_ERRORS.timeLimit]: msg({
		message: `The build ran for more than ${BUILD_LIMIT_MINUTES} minutes and was stopped`,
	}),
	[BUILD_ERRORS.environmentChanged]: msg({
		message:
			"The environment changed during the build; its current snapshot was kept",
	}),
	[BUILD_ERRORS.notRunning]: msg({
		message: "The build is no longer running",
	}),
	[BUILD_ERRORS.templateFailed]: msg({
		message:
			"The template for new workspaces could not be made; the current build was kept",
	}),
	[BUILD_ERRORS.noTemplateToBuildOn]: msg({
		message:
			"The current build has no template to build on; restore an earlier build, then build again",
	}),
};

const CROSS_DEVICE_LINK_HINT = msg({
	message:
		"If [install] hard-links files into /workspace (for example cp -al from a cache in the home folder), it fails: in cloud environments /workspace is a separate mount. Copy with cp -a instead, or fall back to it when the link fails.",
});

/** A fix to show under command output whose cause we know. */
export function buildErrorHint(error: string): MessageDescriptor | null {
	return error.includes("Invalid cross-device link")
		? CROSS_DEVICE_LINK_HINT
		: null;
}
