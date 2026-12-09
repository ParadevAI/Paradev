import { DRIVE_VERSION } from "@superset/db/schema";
import { OVERLAY_ROOT_REGION } from "../../src/lib/sandbox/overlay-root";

export type ActionKind = "SKIP" | "MARK" | "REFUSE" | "CONVERT";

export interface ActionInput {
	archived: boolean;
	version: number;
	sourceKind: "image" | "fork";
	sourceRef: string;
	region: string;
	liveTemplateOfGolden: boolean;
	goldenPresent: boolean;
}

export function decideAction(input: ActionInput): {
	kind: ActionKind;
	reason: string;
} {
	if (input.archived) return { kind: "REFUSE", reason: "archived" };
	if (input.version >= DRIVE_VERSION || input.sourceRef.startsWith("tpl-")) {
		return { kind: "SKIP", reason: `already version ${input.version}` };
	}
	if (input.region !== OVERLAY_ROOT_REGION) {
		return {
			kind: "REFUSE",
			reason: `region ${input.region}: template drives are ${OVERLAY_ROOT_REGION} only`,
		};
	}
	if (input.sourceKind === "image") {
		return { kind: "MARK", reason: "never built" };
	}
	if (input.liveTemplateOfGolden) {
		return {
			kind: "MARK",
			reason: "a live template already belongs to the golden",
		};
	}
	if (!input.goldenPresent) {
		return {
			kind: "REFUSE",
			reason: `golden ${input.sourceRef} is missing or has no snapshot`,
		};
	}
	return { kind: "CONVERT", reason: "saved box" };
}
