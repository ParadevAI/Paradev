import { askJev, JevKeyRejectedError } from "main/lib/jev/ask-jev";
import { decideJevCommand } from "main/lib/jev/jev-decide";
import {
	clearJevKey,
	hasJevKey,
	readJevKey,
	saveJevKey,
} from "main/lib/jev/jev-key-store";
import { decideShorthand } from "main/lib/jev/jev-shortcuts";
import { type JevDecision, jevCommandSchema } from "main/lib/jev/jev-types";
import { z } from "zod";
import { publicProcedure, router } from "../..";

type JevReply =
	| JevDecision
	| { status: "no_key" }
	| { status: "bad_key" }
	| { status: "failed" };

export const createJevRouter = () => {
	return router({
		hasKey: publicProcedure.query(() => hasJevKey()),
		setKey: publicProcedure
			.input(z.object({ key: z.string().trim().min(1).max(500) }))
			.mutation(({ input }) => {
				saveJevKey(input.key);
			}),
		clearKey: publicProcedure.mutation(() => {
			clearJevKey();
		}),
		ask: publicProcedure
			.input(jevCommandSchema)
			.mutation(async ({ input }): Promise<JevReply> => {
				const shorthand = decideShorthand(input);
				if (shorthand) return shorthand;
				const key = readJevKey();
				if (!key) return { status: "no_key" };
				try {
					const answers = await askJev(key, input);
					const decision = decideJevCommand(input, answers);
					if (process.env.NODE_ENV === "development") {
						console.log(
							"[jev] decided:",
							JSON.stringify({ command: input.command, answers, decision }),
						);
					}
					return decision;
				} catch (error) {
					if (error instanceof JevKeyRejectedError) {
						clearJevKey();
						return { status: "bad_key" };
					}
					console.error("[jev] request failed:", error);
					return { status: "failed" };
				}
			}),
	});
};
