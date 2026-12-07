import { describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { createBoxLogScrub, sendableLogArgument } from "./box-log-scrub";

// Made-up values in the shapes a real box's managed environment holds.
const DATABASE_URL =
	"postgresql://app_owner:npg_Q7rT2mWx9KpL@ep-quiet-sky-pooler.us-east-2.aws.neon.tech/app";
const CLIENT_SECRET = "3f9a1c0e8b7d6a5f4e3d2c1b0a9f8e7d6c5b4a39";
const PASSWORD = 'p@ss"w\\rd/2024+x=y&z';
const HOST_SECRET = "hs_6c1f0b9e2d8a4f7e93b5c0d1a2e3f4b5";
const scrub = createBoxLogScrub([
	DATABASE_URL,
	CLIENT_SECRET,
	PASSWORD,
	HOST_SECRET,
	"correct horse battery staple",
	"3000",
]);

describe("createBoxLogScrub", () => {
	it("redacts environment values, token shapes, authorization headers and URL credentials, and leaves the rest of the line", () => {
		const cases: Array<[string, string]> = [
			[
				"2026-11-22T00:16:35.113Z [host-service] listening (address, port): [::] 3000",
				"2026-11-22T00:16:35.113Z [host-service] listening (address, port): [::] 3000",
			],
			[`[supervisor] db: ${DATABASE_URL}`, "[supervisor] db: [redacted]"],
			[`client=${CLIENT_SECRET} ok`, "client=[redacted] ok"],
			[JSON.stringify({ pw: PASSWORD }), '{"pw":"[redacted]"}'],
			[
				`/cb?state=${encodeURIComponent(PASSWORD)}&x=1`,
				"/cb?state=[redacted]&x=1",
			],
			[`gate ${HOST_SECRET}`, "gate [redacted]"],
			[
				"fetch https://x-access-token:ghs_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789@github.com/o/r.git",
				"fetch https://[redacted]@github.com/o/r.git",
			],
			[
				"https://user:hunter2@registry.example.com/npm/",
				"https://[redacted]@registry.example.com/npm/",
			],
			["Authorization: Bearer abc.def-ghi_jkl012", "Authorization: [redacted]"],
			[
				'headers {"authorization":"Basic dXNlcjpwYXNzd29yZA==","accept":"*/*"}',
				'headers {"authorization":"[redacted]","accept":"*/*"}',
			],
			["x-api-key: 9f8e7d6c5b4a", "x-api-key: [redacted]"],
			["token ghp_AbCdEfGhIjKlMnOpQrStUvWxYz012345", "token [redacted]"],
			["key github_pat_11ABCDEFG0abcdefghij_klmnop", "key [redacted]"],
			["stripe sk_live_51HxAbCdEfGhIjKlMn", "stripe [redacted]"],
			["using sk-ant-api03-AbCdEfGhIjKlMnOpQr", "using [redacted]"],
			["slack xoxb-1234567890-abcdefghij", "slack [redacted]"],
			["aws AKIAIOSFODNN7EXAMPLE", "aws [redacted]"],
			["login=correct+horse+battery+staple&next=1", "login=[redacted]&next=1"],
			['{"password":"hunter22"}', '{"password":"[redacted]"}'],
			["client_secret=abc123def456 next", "client_secret=[redacted] next"],
			["API_KEY: q1w2e3r4t5", "API_KEY: [redacted]"],
			["GITHUB_TOKEN=q1w2e3r4t5y6", "GITHUB_TOKEN=[redacted]"],
			["OPENAI_API_KEY=q1w2e3r4t5y6", "OPENAI_API_KEY=[redacted]"],
			["DATABASE_PASSWORD=q1w2e3r4t5y6", "DATABASE_PASSWORD=[redacted]"],
			[
				"AWS_SECRET_ACCESS_KEY=q1w2e3r4t5y6",
				"AWS_SECRET_ACCESS_KEY=[redacted]",
			],
			[
				"/cb?refresh_token=q1w2e3r4t5y6&x=1",
				"/cb?refresh_token=[redacted]&x=1",
			],
			["/cb?x=1&id_token=q1w2e3r4t5y6", "/cb?x=1&id_token=[redacted]"],
			[
				"{ accessToken: 'q1w2e3r4t5y6', refreshToken: 'y6t5r4e3w2q1' }",
				"{ accessToken: '[redacted]', refreshToken: '[redacted]' }",
			],
			['{"clientSecret":"q1w2e3r4t5y6"}', '{"clientSecret":"[redacted]"}'],
			["/cb?accessToken=q1w2e3r4t5y6&x=1", "/cb?accessToken=[redacted]&x=1"],
			["privateKey=q1w2e3r4t5y6", "privateKey=[redacted]"],
			["PGPASSWORD=q1w2e3r4t5y6", "PGPASSWORD=[redacted]"],
			["passphrase=q1w2e3r4t5y6", "passphrase=[redacted]"],
			[
				"/blob?sv=2024&sig=q1w2e3r4t5y6&X-Amz-Signature=y6t5r4e3w2q1",
				"/blob?sv=2024&sig=[redacted]&X-Amz-Signature=[redacted]",
			],
			["exited (signal): signal=SIGTERM", "exited (signal): signal=SIGTERM"],
			[
				'{"password":"two words \\"here\\"","next":1}',
				'{"password":"[redacted]","next":1}',
			],
			["npm npm_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789", "npm [redacted]"],
			["maps AIzaSyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q", "maps [redacted]"],
			[
				"key -----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA\n-----END RSA PRIVATE KEY----- done",
				"key [redacted] done",
			],
			[
				"jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N",
				"jwt [redacted]",
			],
		];
		for (const [text, expected] of cases) {
			expect(scrub(text)).toBe(expected);
		}
	});
});

describe("sendableLogArgument", () => {
	function failedCommand(): Error {
		try {
			execFileSync("sh", ["-c", "echo customer-output >&2; exit 3"], {
				stdio: "pipe",
			});
		} catch (error) {
			return error as Error;
		}
		throw new Error("the command did not fail");
	}

	it("keeps a child process error's name, status and stack frames, and drops its command line and output", () => {
		const sent = sendableLogArgument(failedCommand()) as Error & {
			status?: number;
		};
		expect(sent.name).toBe("Error");
		expect(sent.message).toBe("");
		expect(sent.status).toBe(3);
		expect(Object.keys(sent)).toEqual(["status"]);
		expect(sent.stack?.split("\n")[0]).toBe("Error");
		expect(sent.stack).toContain("    at ");
		expect(sent.stack).not.toContain("customer-output");
		expect(sent.stack).not.toContain("echo");
	});

	it("keeps the first line of any other error's message, cut to 200 characters", () => {
		const error = Object.assign(
			new Error(`${"fatal: ".padEnd(300, "x")}\nhint: customer-branch`),
			{ name: "GitError", code: "ENOENT" },
		);
		const sent = sendableLogArgument(error) as Error & { code?: string };
		expect(sent.name).toBe("GitError");
		expect(sent.message).toBe("fatal: ".padEnd(200, "x"));
		expect(sent.code).toBe("ENOENT");
		expect(sent.stack).not.toContain("customer-branch");
	});

	it("keeps only the name and driver code of a query error", () => {
		const error = Object.assign(
			new Error("Failed query: insert into chat values ($1)\nparams: hello"),
			{
				name: "DrizzleQueryError",
				query: "insert into chat values ($1)",
				params: ["hello"],
				cause: Object.assign(new Error("unsupported Unicode escape"), {
					code: "22P05",
				}),
			},
		);
		const sent = sendableLogArgument(error) as Error & { code?: string };
		expect([sent.name, sent.message, sent.code, sent.stack]).toEqual([
			"DrizzleQueryError",
			"",
			"22P05",
			"DrizzleQueryError",
		]);
	});

	it("reduces errors inside objects and drops output keys from any object", () => {
		class Outcome {
			constructor(
				readonly error: Error,
				readonly output: string,
			) {}
		}
		const sent = sendableLogArgument({
			workspaceId: "w1",
			stderr: "customer-output",
			result: new Outcome(failedCommand(), "customer-output"),
			byId: new Map([["w1", failedCommand()]]),
		}) as { workspaceId: string; result: { error: Error } };
		expect(Object.keys(sent)).toEqual(["workspaceId", "result", "byId"]);
		expect(Object.keys(sent.result)).toEqual(["error"]);
		expect(sent.result.error.stack).not.toContain("customer-output");
		expect(JSON.stringify(sent)).not.toContain("customer-output");
	});

	it("leaves text that is not in an error as it is", () => {
		expect(sendableLogArgument("rejected: customer text")).toBe(
			"rejected: customer text",
		);
	});
});
