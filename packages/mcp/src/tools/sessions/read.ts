import { defineOperation } from "@superset/tools";
import { sessionsRead } from "@superset/tools/operations/sessions/read";
import { mostThatFits } from "../../tool-result";

export const mcpSessionsRead = defineOperation({
	...sessionsRead,
	description: `${sessionsRead.description} A page holds fewer events than \`limit\` when they are large.`,
	async run(input, ctx) {
		const page = await sessionsRead.run(input, ctx);
		if (!page.ok) return page;
		const { length } = page.envelopes;
		const newest = (count: number) => {
			const envelopes = page.envelopes.slice(length - count);
			return {
				...page,
				envelopes,
				nextBefore:
					count < length ? (envelopes[0]?.cursor ?? null) : page.nextBefore,
			};
		};
		return newest(mostThatFits(length, newest));
	},
});
