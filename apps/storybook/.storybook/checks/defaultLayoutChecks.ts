import type { AfterEach } from "storybook/internal/types";
import { findLayoutProblems } from "../../../desktop/src/renderer/lib/storybook/layoutChecks";
import { LAYOUT_CHECKS_BLOCK, LAYOUT_REPORT_TYPE } from "./config";

export interface LayoutChecksParameter {
	skip?: string;
	/** Why the story is wider than the canvas on purpose. */
	wide?: string;
}

export const defaultLayoutChecks: AfterEach = ({
	canvasElement,
	id,
	parameters,
	reporting,
}) => {
	const options = parameters.layoutChecks as LayoutChecksParameter | undefined;
	if (options?.skip !== undefined) {
		if (!options.skip.trim()) {
			throw new Error(`${id}: layoutChecks.skip needs a reason`);
		}
		return;
	}
	if (options?.wide !== undefined && !options.wide.trim()) {
		throw new Error(`${id}: layoutChecks.wide needs a reason`);
	}
	const problems = findLayoutProblems(canvasElement, {
		wide: options?.wide !== undefined,
	});
	if (problems.length === 0) return;
	if (LAYOUT_CHECKS_BLOCK) {
		const lines = problems.map((p) => `${p.check}: ${p.element}`);
		throw new Error(`Layout checks failed:\n${lines.join("\n")}`);
	}
	reporting.addReport({
		type: LAYOUT_REPORT_TYPE,
		status: "warning",
		result: problems,
	});
};
