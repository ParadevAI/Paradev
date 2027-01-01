import { afterEach, expect, setSystemTime, test } from "bun:test";
import type { GenericEndpointContext } from "better-auth";
import type { Jwk } from "better-auth/plugins/jwt";
import { jwksAdapter } from "./cached-jwks";

const key = (id: string): Jwk => ({
	id,
	publicKey: "{}",
	privateKey: "{}",
	createdAt: new Date(),
});

let stored: Jwk[] = [];
const ctx = {
	context: {
		adapter: {
			findMany: async () => stored,
			create: async ({ data }: { data: Omit<Jwk, "id"> }) => ({
				...data,
				id: "created",
			}),
		},
	},
} as unknown as GenericEndpointContext;

afterEach(async () => {
	await jwksAdapter().createJwk(key("clears-the-cache"), ctx);
	setSystemTime();
});

test("a running API stops using a removed key within 60 seconds", async () => {
	const adapter = jwksAdapter();
	await adapter.createJwk(key("clears-the-cache"), ctx);
	const start = Date.now();
	const ids = async () => (await adapter.getJwks(ctx)).map(({ id }) => id);

	setSystemTime(start);
	stored = [key("removed")];
	expect(await ids()).toEqual(["removed"]);

	stored = [];
	setSystemTime(start + 59_999);
	expect(await ids()).toEqual(["removed"]);

	setSystemTime(start + 60_000);
	expect(await ids()).toEqual([]);
});
