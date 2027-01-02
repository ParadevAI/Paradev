import type { AnyOperation } from "@superset/tools";
import { z } from "zod";
import { mostThatFits } from "../tool-result";

/** Keeps the newest lines of a tool's `text` inside the size budget, and adds `offset` for the older ones. */
export function pagedText(operation: AnyOperation): AnyOperation {
	return {
		...operation,
		description: `${operation.description} A long text is cut to its newest lines; \`note\` then says how to get the older ones.`,
		input: operation.input.safeExtend({
			offset: z
				.number()
				.int()
				.min(0)
				.default(0)
				.describe(
					"Skip this many lines from the end, to get the ones before an earlier call.",
				),
		}),
		async run({ offset, maxLines, ...input }, ctx) {
			const output = await operation.run(
				{ ...input, maxLines: offset ? undefined : maxLines },
				ctx,
			);
			const lines: string[] = output.text.split("\n");
			const end = Math.max(0, lines.length - offset);
			const page = (count: number) => {
				if (count === lines.length) return output;
				const start = end - count;
				const older = `Pass offset ${lines.length - start} for the ones before them.`;
				return {
					note: `Lines ${start + 1} to ${end} of ${lines.length}.${start > 0 ? ` ${older}` : ""}`,
					...output,
					text: lines.slice(start, end).join("\n"),
				};
			};
			return page(mostThatFits(Math.min(maxLines ?? end, end), page));
		},
	};
}
