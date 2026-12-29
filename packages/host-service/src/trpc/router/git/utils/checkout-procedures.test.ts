import { expect, test } from "bun:test";
import type { HostServiceContext } from "../../../../types";
import { createCallerFactory, router } from "../../../index";
import { createCheckoutProcedures } from "./checkout-procedures";

const ctx = { isAuthenticated: true } as unknown as HostServiceContext;

test("a query waits for the checkout, and its timeout starts after the wait", async () => {
	let endCheckout = () => {};
	const checkout = new Promise<void>((resolve) => {
		endCheckout = resolve;
	});
	const { queryProcedure } = createCheckoutProcedures(() => checkout);
	let ran = false;
	const caller = createCallerFactory(
		router({
			status: queryProcedure.meta({ timeoutMs: 5 }).query(() => {
				ran = true;
				return "clean";
			}),
		}),
	)(ctx);

	const status = caller.status();
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(ran).toBe(false);

	endCheckout();
	expect(await status).toBe("clean");
});
