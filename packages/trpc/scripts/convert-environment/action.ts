import { DRIVE_VERSION } from "@superset/db/schema";
import type { RegionDrives } from "../../src/lib/sandbox/overlay-root";

export type ActionKind = "SKIP" | "REFUSE" | "CONVERT" | "VERSION";

export interface ActionInput {
	archived: boolean;
	sourceKind: "image" | "fork";
	sourceRef: string;
	version: number;
	region: string;
	regionDrives: RegionDrives;
	liveTemplateOfGolden: boolean;
	/** A build started less than the stale window ago is still running. */
	buildRunning: boolean;
	/** Any earlier build left a template drive that is not deleted. */
	anyLiveTemplate: boolean;
	goldenPresent: boolean;
}

export function regionDrivesRefusal(
	region: string,
	drives: RegionDrives,
): string | null {
	if ("lookupFailed" in drives)
		return `agents drive lookup for ${region} failed: ${drives.lookupFailed}`;
	return drives.found
		? null
		: `${region} has no agents drive for today's bundle`;
}

/** Decided by what the environment forks; its version matters only for one that forks nothing. */
export function decideAction(input: ActionInput): {
	kind: ActionKind;
	reason: string;
} {
	if (input.archived) return { kind: "REFUSE", reason: "archived" };
	if (input.sourceRef.startsWith("tpl-")) {
		return { kind: "SKIP", reason: "already on a template drive" };
	}
	if (input.sourceKind === "image" && input.version >= DRIVE_VERSION) {
		return { kind: "SKIP", reason: "never built and already on drives" };
	}
	const noDrives = regionDrivesRefusal(input.region, input.regionDrives);
	if (noDrives) return { kind: "REFUSE", reason: noDrives };
	if (input.sourceKind === "image") {
		if (input.buildRunning)
			return { kind: "REFUSE", reason: "a build is running" };
		if (input.anyLiveTemplate)
			return {
				kind: "REFUSE",
				reason: "an earlier build left a template drive",
			};
		return { kind: "VERSION", reason: "never built: only its version changes" };
	}
	if (input.liveTemplateOfGolden) {
		return {
			kind: "SKIP",
			reason: "a live template already belongs to the golden",
		};
	}
	if (!input.goldenPresent) {
		return {
			kind: "REFUSE",
			reason: `golden ${input.sourceRef} is missing or has no snapshot`,
		};
	}
	return { kind: "CONVERT", reason: "forks a golden with no live template" };
}
