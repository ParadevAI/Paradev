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

/** CONVERT follows what the environment forks, not its version: the migration fill marks saved boxes 2 too. */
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
	if (input.sourceKind === "image" || input.liveTemplateOfGolden) {
		const why =
			input.sourceKind === "image"
				? "never built"
				: "a live template already belongs to the golden";
		return input.version >= DRIVE_VERSION
			? { kind: "SKIP", reason: `${why}, already version ${input.version}` }
			: { kind: "MARK", reason: why };
	}
	if (!input.goldenPresent) {
		return {
			kind: "REFUSE",
			reason: `golden ${input.sourceRef} is missing or has no snapshot`,
		};
	}
	return { kind: "CONVERT", reason: "forks a golden with no live template" };
}
