import { type AnyOperation, defineOperation } from "@superset/tools";
import { pagesList } from "@superset/tools/operations/pages/list";
import { mostThatFits } from "../../tool-result";

type Page = Awaited<ReturnType<typeof pagesList.run>>["items"][number];

function toListedRow({
	thumbnailStorageKey: _thumbnailStorageKey,
	thumbnailUrl: _thumbnailUrl,
	viewUrl: _viewUrl,
	...page
}: Page) {
	return page;
}

export const mcpPagesList: AnyOperation = defineOperation({
	...pagesList,
	description: `${pagesList.description} A batch holds fewer pages than \`limit\` when the rows are large.`,
	async run(input, ctx) {
		const list = async (limit = input.limit) => {
			const { items, nextCursor } = await pagesList.run(
				{ ...input, limit },
				ctx,
			);
			return { items: items.map(toListedRow), nextCursor };
		};
		for (let batch = await list(); ; ) {
			const { items, nextCursor } = batch;
			const fits = mostThatFits(items.length, (count) => ({
				items: items.slice(0, count),
				nextCursor,
			}));
			if (fits === items.length) return batch;
			batch = await list(fits);
		}
	},
});
