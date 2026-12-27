import { z } from "zod";
import { publicProcedure, router } from "..";

const claimed = new Set<string>();

export const createAppRunRouter = () => {
	return router({
		/** True for the first caller of a key in this app run, across windows and reloads. */
		claimOnce: publicProcedure
			.input(z.object({ key: z.string().min(1).max(200) }))
			.mutation(({ input }) => {
				if (claimed.has(input.key)) return false;
				claimed.add(input.key);
				return true;
			}),
	});
};
