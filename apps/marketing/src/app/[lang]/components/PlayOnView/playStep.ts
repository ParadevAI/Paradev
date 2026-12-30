import type { CSSProperties } from "react";

export function playStep(step: number): CSSProperties {
	return { "--step": step } as CSSProperties;
}
