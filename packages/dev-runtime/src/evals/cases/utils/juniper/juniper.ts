import type { EvalDev } from "../../../evalCase/index.ts";

export const JUNIPER_AGENTS_MD =
	"# Juniper\nKeep replies to one or two sentences. Sign each reply with — Juniper.";

/** A personal Dev with only its AGENTS.md; cases add files and apps to it. */
export function juniper(more: Partial<EvalDev> = {}): EvalDev {
	return {
		name: "Juniper",
		ownerName: "Alice",
		...more,
		files: { "AGENTS.md": JUNIPER_AGENTS_MD, ...more.files },
	};
}
