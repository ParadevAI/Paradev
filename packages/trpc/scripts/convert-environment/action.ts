import { DRIVE_VERSION } from "@superset/db/schema";

export type ActionKind = "SKIP" | "REFUSE" | "CONVERT" | "VERSION";

export interface ActionInput {
	archived: boolean;
	sourceKind: "image" | "fork";
	sourceRef: string;
	version: number;
	region: string;
	regionHasDrives: boolean;
	liveTemplateOfGolden: boolean;
	goldenPresent: boolean;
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
	if (!input.regionHasDrives) {
		return {
			kind: "REFUSE",
			reason: `${input.region} has no agents drive for today's bundle`,
		};
	}
	if (input.sourceKind === "image") {
		return input.version >= DRIVE_VERSION
			? { kind: "SKIP", reason: "never built and already on drives" }
			: { kind: "VERSION", reason: "never built: only its version changes" };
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
