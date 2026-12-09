import { OVERLAY_ROOT_REGION } from "../../src/lib/sandbox/overlay-root";

export type ActionKind = "SKIP" | "REFUSE" | "CONVERT";

export interface ActionInput {
	archived: boolean;
	sourceKind: "image" | "fork";
	sourceRef: string;
	region: string;
	liveTemplateOfGolden: boolean;
	goldenPresent: boolean;
}

/** Decided by what the environment forks, never by its version. */
export function decideAction(input: ActionInput): {
	kind: ActionKind;
	reason: string;
} {
	if (input.archived) return { kind: "REFUSE", reason: "archived" };
	if (input.sourceRef.startsWith("tpl-")) {
		return { kind: "SKIP", reason: "already on a template drive" };
	}
	if (input.region !== OVERLAY_ROOT_REGION) {
		return {
			kind: "REFUSE",
			reason: `region ${input.region}: template drives are ${OVERLAY_ROOT_REGION} only`,
		};
	}
	if (input.sourceKind === "image") {
		return { kind: "SKIP", reason: "never built: no saved box to move" };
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
