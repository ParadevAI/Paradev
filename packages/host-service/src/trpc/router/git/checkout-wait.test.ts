import { expect, test } from "bun:test";
import { gitRouter } from "./git";
import { checkoutProcedure } from "./utils/checkout-procedures";

type WithMiddlewares = { _def: { middlewares: unknown[] } };

test("only the pull request procedures run before the boot checkout ends", () => {
	const checkoutWait = (
		checkoutProcedure as unknown as WithMiddlewares
	)._def.middlewares.at(-1);
	const withoutWait = Object.entries(
		gitRouter._def.procedures as unknown as Record<string, WithMiddlewares>,
	)
		.filter(([, { _def }]) => !_def.middlewares.includes(checkoutWait))
		.map(([name]) => name)
		.sort();

	expect(withoutWait).toEqual([
		"getCheckJobLogs",
		"getPullRequest",
		"getPullRequestThreads",
		"replyToReviewThread",
		"setReviewThreadResolution",
	]);
});
