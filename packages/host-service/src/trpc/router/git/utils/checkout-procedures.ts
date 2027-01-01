import { awaitSandboxCheckout } from "../../../../runtime/sandbox-checkout";
import { protectedProcedure, timeoutMiddleware } from "../../../index";

export function createCheckoutProcedures(checkoutEnded: () => Promise<void>) {
	const procedure = protectedProcedure.use(async ({ ctx, next }) => {
		await checkoutEnded();
		return next({ ctx });
	});
	return { procedure, queryProcedure: procedure.use(timeoutMiddleware) };
}

/**
 * For procedures that run git in the workspace's checkout. A cloud workspace
 * accepts requests while its boot script still writes that checkout. A git
 * that takes `index.lock` or writes `FETCH_HEAD` then makes the boot checkout
 * fail, and the box clones the repository again. The query timeout starts
 * after the wait.
 */
export const {
	procedure: checkoutProcedure,
	queryProcedure: checkoutQueryProcedure,
} = createCheckoutProcedures(awaitSandboxCheckout);
