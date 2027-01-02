import type { AnyOperation } from "@superset/tools";
import { z } from "zod";
import { mostThatFits } from "../tool-result";

const DEFAULT_PAGE_SIZE = 500;

export function pagedList(
	operation: AnyOperation,
	pageSize = DEFAULT_PAGE_SIZE,
): AnyOperation {
	const own = operation.input.shape;
	const ownMaximum: number | undefined =
		own.limit && !own.offset ? own.limit.unwrap().maxValue : undefined;
	return {
		...operation,
		description: `${operation.description} When rows are left out, \`note\` says how to get them.`,
		input: operation.input.safeExtend({
			limit:
				own.limit ??
				z
					.number()
					.int()
					.min(1)
					.default(pageSize)
					.describe(`Return at most this many rows. Default ${pageSize}.`),
			offset:
				own.offset ??
				z
					.number()
					.int()
					.min(0)
					.default(0)
					.describe(
						"Skip this many rows, to get the ones after an earlier call. Start at 0 again if you changed any rows.",
					),
		}),
		async run({ limit, offset, ...filters }, ctx) {
			const output = await operation.run(
				{
					...filters,
					...(own.limit && { limit: ownMaximum ?? limit }),
					...(own.offset && { offset }),
				},
				ctx,
			);
			const { note: ownNote, ...fields } = Array.isArray(output)
				? { note: undefined, result: output }
				: output;
			const length = Math.max(
				0,
				...Object.values(fields).map((value) =>
					Array.isArray(value) ? value.length : 0,
				),
			);
			const start = own.offset ? 0 : offset;
			const left = Math.max(0, length - start);
			const mayHaveMore = own.offset && !ownNote && left >= limit;
			const isWholeList = !own.offset && length !== ownMaximum;
			const wasCompleted = (value: unknown) =>
				Array.isArray(value) &&
				value.length > 0 &&
				value.length <= start &&
				left > 0;

			const page = (count: number) => {
				const end = start + count;
				const rest =
					end < length || mayHaveMore
						? `Pass offset ${offset + count} for the next ones.`
						: length === ownMaximum &&
							`This tool can list only the first ${ownMaximum}.`;
				if (count === length && !rest) return output;
				return {
					...(isWholeList && { total: length }),
					note: [
						isWholeList ? `${count} of ${length} rows.` : `${count} rows.`,
						rest,
						ownNote,
					]
						.filter(Boolean)
						.join(" "),
					...Object.fromEntries(
						Object.entries(fields)
							.filter(([, value]) => !wasCompleted(value))
							.map(([key, value]) => [
								key,
								Array.isArray(value) ? value.slice(start, end) : value,
							]),
					),
				};
			};
			return page(mostThatFits(Math.min(limit, left), page));
		},
	};
}
