import type { AnyOperation } from "@superset/tools";
import { z } from "zod";
import { mostThatFits } from "../tool-result";

export const DEFAULT_PAGE_SIZE = 200;

export function pagedList(
	operation: AnyOperation,
	pageSize = DEFAULT_PAGE_SIZE,
): AnyOperation {
	const own = operation.input.shape;
	const howToGetTheRest = own.limit
		? "A page holds fewer rows than `limit` when they are large; `note` then says how to get the next ones."
		: "When rows are left out, `note` says how to get them.";
	return {
		...operation,
		description: `${operation.description} ${howToGetTheRest}`,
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
						"Skip this many rows, to get the ones after an earlier call.",
					),
		}),
		async run({ limit, offset, ...filters }, ctx) {
			const output = await operation.run(
				{
					...filters,
					...(own.limit && {
						limit: offset && !own.offset ? own.limit.unwrap().maxValue : limit,
					}),
					...(own.offset && { offset }),
				},
				ctx,
			);
			const { note: ownNote, ...lists } = Array.isArray(output)
				? { note: undefined, result: output }
				: output;
			const length = Math.max(
				0,
				...Object.values(lists).map((value) =>
					Array.isArray(value) ? value.length : 0,
				),
			);
			const start = own.offset ? 0 : offset;
			const page = (count: number) => {
				if (count === length) return output;
				const end = start + count;
				return {
					...(!own.limit && { total: length }),
					note: [
						own.limit ? `${count} rows.` : `${count} of ${length} rows.`,
						end < length && `Pass offset ${offset + count} for the next ones.`,
						ownNote,
					]
						.filter(Boolean)
						.join(" "),
					...Object.fromEntries(
						Object.entries(lists).map(([key, value]) => [
							key,
							Array.isArray(value) ? value.slice(start, end) : value,
						]),
					),
				};
			};
			const left = Math.max(0, length - start);
			return page(mostThatFits(Math.min(limit ?? left, left), page));
		},
	};
}
