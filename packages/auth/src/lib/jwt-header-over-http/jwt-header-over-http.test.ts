import { describe, expect, test } from "bun:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { bearer } from "better-auth/plugins";
import { jwt } from "better-auth/plugins/jwt";
import { jwtHeaderOverHttp } from "./jwt-header-over-http";

async function setup() {
	let minted = 0;
	const auth = betterAuth({
		secret: "test-secret-at-least-32-characters-long",
		baseURL: "http://localhost:3000",
		database: memoryAdapter({
			user: [],
			session: [],
			account: [],
			verification: [],
			jwks: [],
		}),
		emailAndPassword: { enabled: true },
		plugins: [
			bearer(),
			jwtHeaderOverHttp(
				jwt({
					jwt: {
						definePayload: async ({ user }: { user: { id: string } }) => {
							minted++;
							return { sub: user.id };
						},
					},
				}),
			),
		],
	});
	const { token } = await auth.api.signUpEmail({
		body: { email: "a@example.com", password: "password1234", name: "A" },
	});
	const headers = new Headers({ authorization: `Bearer ${token}` });
	return { auth, headers, minted: () => minted };
}

describe("jwtHeaderOverHttp", () => {
	test("an in-process getSession mints no token", async () => {
		const { auth, headers, minted } = await setup();
		const before = minted();
		const session = await auth.api.getSession({ headers });
		expect(session?.user.email).toBe("a@example.com");
		expect(minted()).toBe(before);
	});

	test("an HTTP get-session still sends set-auth-jwt", async () => {
		const { auth, headers, minted } = await setup();
		const before = minted();
		const res = await auth.handler(
			new Request("http://localhost:3000/api/auth/get-session", { headers }),
		);
		expect(res.status).toBe(200);
		expect(res.headers.get("set-auth-jwt")).toBeTruthy();
		expect(minted()).toBe(before + 1);
	});
});
