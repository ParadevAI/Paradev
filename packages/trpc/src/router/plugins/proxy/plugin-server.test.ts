import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
	CallToolRequestSchema,
	type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { readPluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { readMissingPermission } from "@superset/shared/plugins/missing-permission";
import { at } from "../../../../test/at";
import { memoryRedis, unreachableRedis } from "../../../../test/session-redis";
import {
	buildPluginServer,
	endUpstreamSessions,
	notInstalledServer,
	type ObserveToolCall,
} from "./plugin-server";
import {
	installUrl,
	type PluginTarget,
	PluginTargetError,
} from "./resolve-target";
import {
	type ResumableSession,
	type UpstreamSessions,
	upstreamSessions,
} from "./upstream-sessions";

const TOOL: Tool = {
	name: "send_email",
	description: "Sends a new email immediately",
	inputSchema: {
		type: "object",
		properties: { body: { type: "string" } },
		required: ["body"],
	},
};

const ACCOUNTS = [
	{ connectionId: "id-personal", userLabel: "satya@gmail.com" },
	{ connectionId: "id-work", userLabel: "work" },
];

interface Call {
	name: string;
	args: Record<string, unknown>;
	credential: string;
}

function hostedTarget(connectionId: string, calls: Call[]): PluginTarget {
	return {
		kind: "first-party",
		plugin: "gmail",
		marketplace: "superset",
		version: "1.0.0",
		connectionId,
		secrets: {
			accessToken: `token-${connectionId}`,
			refreshToken: null,
			config: {},
		} as never,
		build: {
			getTools: () => [TOOL],
			credential: (secrets) => secrets.accessToken ?? "",
			callTool: async (name, args, credential) => {
				calls.push({ name, args, credential });
				return { content: [{ type: "text", text: `sent with ${credential}` }] };
			},
		},
	};
}

function expiredTarget(): PluginTarget {
	return {
		kind: "needs-auth",
		plugin: "gmail",
		marketplace: "superset",
		version: "1.0.0",
		connector: "google",
		connectorLabel: "Google",
		connectUrl: "https://api.superset.test/api/connectors/google/connect",
		cause: "expired",
		account: { connectionId: "conn-maya", accountLabel: "maya@acme.dev" },
		reason: "the token expired",
	};
}

async function connect(
	target: PluginTarget,
	rejected: string[] = [],
	sessions?: UpstreamSessions,
	observe?: ObserveToolCall,
) {
	return linked(
		await buildPluginServer(target, {
			sessions,
			observe,
			recordRejection: async (connectionId) => {
				rejected.push(connectionId);
			},
		}),
	);
}

async function linked(server: Server) {
	const [clientTransport, serverTransport] =
		InMemoryTransport.createLinkedPair();
	const client = new Client({ name: "test", version: "1.0.0" });
	await Promise.all([
		server.connect(serverTransport),
		client.connect(clientTransport),
	]);
	return {
		client,
		close: async () => {
			await client.close();
			await server.close();
		},
	};
}

function hostedBuild(target: (connectionId: string) => PluginTarget) {
	const hosted = target("any");
	if (hosted.kind !== "first-party") throw new Error("unexpected target");
	return hosted.build;
}

let layoutsBuilt = 0;

// The server caches each account layout by plugin version, so every target
// gets its own version to keep one test's layout out of the next.
function multiTarget(
	resolve: (connectionId: string) => Promise<PluginTarget>,
	hosted?: PluginTarget extends { hosted?: infer H } ? H : never,
): PluginTarget {
	return {
		kind: "multi",
		plugin: "gmail",
		marketplace: "superset",
		version: `1.0.${++layoutsBuilt}`,
		connector: "google",
		connectorLabel: "Google",
		accounts: ACCOUNTS,
		...(hosted ? { hosted } : {}),
		resolve,
	};
}

describe("a plugin server with two accounts", () => {
	test("advertises one tool list with the account as a required argument", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) => hostedTarget(id, calls)),
		);

		try {
			const { tools } = await client.listTools();
			expect(tools).toHaveLength(1);
			expect(at(tools).name).toBe("send_email");

			const properties = at(tools).inputSchema.properties as Record<
				string,
				Record<string, unknown>
			>;
			expect(properties.superset_account?.enum).toEqual([
				"id-personal",
				"id-work",
			]);
			expect(at(tools).inputSchema.required).toContain("superset_account");
			expect(client.getInstructions()).toContain("2 accounts");
		} finally {
			await close();
		}
	});

	test("runs the call under the chosen account and forwards no account argument", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) => hostedTarget(id, calls)),
		);

		try {
			const result = await client.callTool({
				name: "send_email",
				arguments: { superset_account: "id-personal", body: "hi" },
			});

			expect(calls).toHaveLength(1);
			expect(at(calls).args).toEqual({ body: "hi" });
			expect(at(calls).credential).toBe("token-id-personal");
			expect(result.isError).toBeFalsy();
			expect(JSON.stringify(result.content)).toContain("token-id-personal");
			expect(JSON.stringify(result.content)).toContain(
				"(acted as satya@gmail.com)",
			);
			expect(result._meta).toMatchObject({ superset_account: "id-personal" });
		} finally {
			await close();
		}
	});

	test("the label picks the right account", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) => hostedTarget(id, calls)),
		);

		try {
			await client.callTool({
				name: "send_email",
				arguments: { superset_account: "work", body: "hi" },
			});
			expect(at(calls).credential).toBe("token-id-work");
		} finally {
			await close();
		}
	});

	test("a call with no account is a tool error naming the choices, not a transport failure", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) => hostedTarget(id, calls)),
		);

		try {
			const result = await client.callTool({
				name: "send_email",
				arguments: { body: "hi" },
			});

			expect(result.isError).toBe(true);
			expect(JSON.stringify(result.content)).toContain("pass superset_account");
			expect(JSON.stringify(result.content)).toContain("id-work (work)");
			expect(calls).toHaveLength(0);
		} finally {
			await close();
		}
	});

	test("an account the caller does not have is a tool error", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) => hostedTarget(id, calls)),
		);

		try {
			const result = await client.callTool({
				name: "send_email",
				arguments: { superset_account: "id-someone-else", body: "hi" },
			});

			expect(result.isError).toBe(true);
			expect(JSON.stringify(result.content)).toContain(
				"is not a connected Google account",
			);
			expect(calls).toHaveLength(0);
		} finally {
			await close();
		}
	});

	test("an expired account returns its reconnect link and leaves the other working", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) =>
				id === "id-personal" ? expiredTarget() : hostedTarget(id, calls),
			),
		);

		try {
			const expired = await client.callTool({
				name: "send_email",
				arguments: { superset_account: "id-personal", body: "hi" },
			});
			expect(expired.isError).toBe(true);
			expect(JSON.stringify(expired.content)).toContain(
				"needs to be reconnected",
			);
			expect(JSON.stringify(expired.content)).toContain(
				"/api/connectors/google/connect",
			);

			const live = await client.callTool({
				name: "send_email",
				arguments: { superset_account: "id-work", body: "hi" },
			});
			expect(live.isError).toBeFalsy();
			expect(calls).toHaveLength(1);
		} finally {
			await close();
		}
	});

	test("the tool list comes from a live account when the first one is expired", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) =>
				id === "id-work" ? expiredTarget() : hostedTarget(id, calls),
			),
		);

		try {
			const { tools } = await client.listTools();
			expect(tools).toHaveLength(1);
			expect(at(tools).inputSchema.required).toContain("superset_account");
		} finally {
			await close();
		}
	});
});

describe("a plugin server with one account", () => {
	test("is unchanged: no account argument anywhere", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(hostedTarget("id-work", calls));

		try {
			const { tools } = await client.listTools();
			expect(at(tools).inputSchema.properties).not.toHaveProperty(
				"superset_account",
			);
			expect(at(tools).inputSchema.required).toEqual(["body"]);

			const result = await client.callTool({
				name: "send_email",
				arguments: { body: "hi" },
			});
			expect(result.isError).toBeFalsy();
			expect(at(calls).args).toEqual({ body: "hi" });
			expect(at(calls).credential).toBe("token-id-work");
		} finally {
			await close();
		}
	});
});

describe("which account the tool list comes from", () => {
	test("a hosted plugin asks no account what its tools are", async () => {
		const resolved: string[] = [];
		const calls: Call[] = [];
		const hosted = {
			getTools: () => [TOOL],
			credential: () => "c",
			callTool: async () => ({ content: [] }),
		};
		const { client, close } = await connect(
			multiTarget(async (id) => {
				resolved.push(id);
				return hostedTarget(id, calls);
			}, hosted as never),
		);

		try {
			const { tools } = await client.listTools();
			expect(tools).toHaveLength(1);
			const properties = at(tools).inputSchema.properties as Record<
				string,
				{ enum: string[] }
			>;
			expect(properties.superset_account?.enum).toEqual([
				"id-personal",
				"id-work",
			]);
			expect(resolved).toEqual([]);
		} finally {
			await close();
		}
	});

	test("an account whose credential was rejected is not offered", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) =>
				id === "id-personal" ? expiredTarget() : hostedTarget(id, calls),
			),
		);

		try {
			const { tools } = await client.listTools();
			const properties = at(tools).inputSchema.properties as Record<
				string,
				{ enum: string[] }
			>;

			expect(properties.superset_account?.enum).toEqual(["id-work"]);
		} finally {
			await close();
		}
	});

	test("an account the vendor could not answer for is still offered", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) => {
				if (id === "id-personal") throw new Error("socket hang up");
				return hostedTarget(id, calls);
			}),
		);

		try {
			const { tools } = await client.listTools();
			const properties = at(tools).inputSchema.properties as Record<
				string,
				{ enum: string[] }
			>;

			expect(properties.superset_account?.enum).toEqual([
				"id-personal",
				"id-work",
			]);
		} finally {
			await close();
		}
	});
});

describe("a vendor rejecting the credential mid-session", () => {
	function rejectingTarget(
		connectionId: string,
	): Extract<PluginTarget, { kind: "first-party" }> {
		return {
			kind: "first-party",
			plugin: "gmail",
			marketplace: "superset",
			version: "1.0.0",
			connectionId,
			secrets: {
				accessToken: "revoked",
				refreshToken: null,
				config: {},
			} as never,
			build: {
				getTools: () => [TOOL],
				credential: () => "revoked",
				callTool: async () => {
					throw Object.assign(
						new Error("Gmail API error: invalid credentials"),
						{
							code: 401,
						},
					);
				},
			},
		};
	}

	test("a single-account call answers with a reconnect result, not a protocol error", async () => {
		const { client, close } = await connect(rejectingTarget("id-work"));

		try {
			const result = await client.callTool({
				name: "send_email",
				arguments: { body: "hi" },
			});

			expect(result.isError).toBe(true);
			expect(JSON.stringify(result.content)).toContain(
				"Ask the user to reconnect it",
			);
		} finally {
			await close();
		}
	});

	test("a multi-account call marks the account and names it in the error", async () => {
		const rejected: string[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) =>
				id === "id-personal" ? rejectingTarget(id) : hostedTarget(id, []),
			),
			rejected,
		);

		try {
			const result = await client.callTool({
				name: "send_email",
				arguments: { superset_account: "id-personal", body: "hi" },
			});

			expect(result.isError).toBe(true);
			expect(JSON.stringify(result.content)).toContain("rejected");
			expect(JSON.stringify(result.content)).toContain("satya@gmail.com");
			expect(rejected).toEqual(["id-personal"]);
		} finally {
			await close();
		}
	});

	test("an error without a 401 code is a plain tool failure, nothing marked", async () => {
		const target = rejectingTarget("id-work");
		target.build.callTool = async () => {
			throw new Error("Gmail API error: backend blew up");
		};
		const { client, close } = await connect(target);

		try {
			await expect(
				client.callTool({ name: "send_email", arguments: { body: "hi" } }),
			).rejects.toThrow("backend blew up");
		} finally {
			await close();
		}
	});
});

describe("a login without a permission", () => {
	const refusing = (connectionId: string): PluginTarget => {
		const target = hostedTarget(connectionId, []);
		if (target.kind !== "first-party") throw new Error("unexpected target");
		return {
			...target,
			grant: { connectorLabel: "Google", grantedAt: 42, scopes: [] },
			build: {
				...target.build,
				callTool: async () => ({
					isError: true,
					content: [{ type: "text", text: "API error: missing_scope" }],
				}),
			},
		};
	};

	test.each([
		["one account", () => refusing("id-work"), {}],
		[
			"the chosen one of two accounts",
			() =>
				multiTarget(async (id) => refusing(id), hostedBuild(refusing) as never),
			{ superset_account: "id-work" },
		],
	])("names %s and leaves it connected", async (_which, target, args) => {
		const rejected: string[] = [];
		const { client, close } = await connect(target(), rejected);
		const result = await client.callTool({
			name: "send_email",
			arguments: { body: "hi", ...args },
		});
		await close();

		const [first] = result.content as { text: string }[];
		expect(readMissingPermission(first?.text ?? "")).toEqual({
			connectionId: "id-work",
			grantedAt: 42,
			failedAt: expect.any(Number),
			scopes: [],
		});
		expect(result.isError).toBe(true);
		expect(rejected).toEqual([]);
	});
});

describe("a plugin we host", () => {
	test("a call names the connection it ran under", async () => {
		const observed: Parameters<ObserveToolCall>[0][] = [];
		const { client, close } = await connect(
			hostedTarget("id-work", []),
			[],
			undefined,
			(call) => observed.push(call),
		);

		try {
			await client.callTool({ name: "send_email", arguments: { body: "hi" } });
			expect(
				observed.map(({ outcome, connectionId }) => ({
					outcome,
					connectionId,
				})),
			).toEqual([{ outcome: "ok", connectionId: "id-work" }]);
		} finally {
			await close();
		}
	});
});

describe("what a failed call is reported as", () => {
	test("our own throw is the proxy's error, and a bad account argument is the tool's", async () => {
		const observed: Parameters<ObserveToolCall>[0][] = [];
		const target = hostedTarget("id-work", []);
		if (target.kind !== "first-party") throw new Error("unreachable");
		target.build.callTool = async () => {
			throw new Error("backend blew up");
		};
		const { client, close } = await connect(target, [], undefined, (call) =>
			observed.push(call),
		);
		const multi = await connect(
			multiTarget(async (id) => hostedTarget(id, [])),
			[],
			undefined,
			(call) => observed.push(call),
		);

		try {
			await expect(
				client.callTool({ name: "send_email", arguments: { body: "hi" } }),
			).rejects.toThrow("backend blew up");
			const refused = await multi.client.callTool({
				name: "send_email",
				arguments: { body: "hi" },
			});

			expect(refused._meta).toEqual({
				"sh.superset/error": {
					source: "tool",
					code: "invalid_account_argument",
				},
			});
			expect(
				observed.map(({ outcome, errorCode }) => ({ outcome, errorCode })),
			).toEqual([
				{ outcome: "proxy_error", errorCode: undefined },
				{ outcome: "tool_error", errorCode: "invalid_account_argument" },
			]);
		} finally {
			await close();
			await multi.close();
		}
	});
});

describe("a call the caller cancels", () => {
	test("is reported as cancelled, not as our error", async () => {
		const observed: Parameters<ObserveToolCall>[0][] = [];
		const target = hostedTarget("id-work", []);
		if (target.kind !== "first-party") throw new Error("unreachable");
		target.build.callTool = () =>
			new Promise((_, reject) =>
				setTimeout(() => reject(new Error("finished late")), 30),
			);
		const { client, close } = await connect(target, [], undefined, (call) =>
			observed.push(call),
		);
		const abort = new AbortController();

		try {
			const call = client.callTool(
				{ name: "send_email", arguments: { body: "hi" } },
				undefined,
				{ signal: abort.signal },
			);
			await new Promise((resolve) => setTimeout(resolve, 10));
			abort.abort();
			await expect(call).rejects.toThrow();
			await new Promise((resolve) => setTimeout(resolve, 50));
			expect(observed.map((call) => call.outcome)).toEqual(["cancelled"]);
		} finally {
			await close();
		}
	});
});

describe("a call cancelled before it returns", () => {
	test("is reported as cancelled even when it then succeeds", async () => {
		const observed: Parameters<ObserveToolCall>[0][] = [];
		const target = hostedTarget("id-work", []);
		if (target.kind !== "first-party") throw new Error("unreachable");
		target.build.callTool = () =>
			new Promise((resolve) =>
				setTimeout(
					() => resolve({ content: [{ type: "text", text: "sent" }] }),
					30,
				),
			);
		const { client, close } = await connect(target, [], undefined, (call) =>
			observed.push(call),
		);
		const abort = new AbortController();

		try {
			const call = client.callTool(
				{ name: "send_email", arguments: { body: "hi" } },
				undefined,
				{ signal: abort.signal },
			);
			await new Promise((resolve) => setTimeout(resolve, 10));
			abort.abort();
			await expect(call).rejects.toThrow();
			await new Promise((resolve) => setTimeout(resolve, 50));
			expect(observed.map((call) => call.outcome)).toEqual(["cancelled"]);
		} finally {
			await close();
		}
	});
});

describe("a plugin with no usable connection", () => {
	test("authenticate returns a connect request the chat can render", async () => {
		const observed: Parameters<ObserveToolCall>[0][] = [];
		const { client, close } = await connect(
			expiredTarget(),
			[],
			undefined,
			(call) => observed.push(call),
		);

		try {
			const result = await client.callTool({
				name: "authenticate",
				arguments: {},
			});
			expect(result.isError).toBe(true);
			expect(JSON.stringify(result.content)).toContain(
				"https://api.superset.test/api/connectors/google/connect",
			);
			expect(readPluginConnectRequest(result.structuredContent)).toEqual({
				plugin: "gmail",
				marketplace: "superset",
				connector: "google",
				connectorLabel: "Google",
				connectUrl: "https://api.superset.test/api/connectors/google/connect",
				reason: "expired",
				accounts: [
					{
						connectionId: "conn-maya",
						label: "maya@acme.dev",
						connectUrl:
							"https://api.superset.test/api/connectors/google/connect",
					},
				],
			});
			expect(observed).toEqual([
				{
					tool: "authenticate",
					outcome: "needs_auth",
					durationMs: expect.any(Number),
					errorCode: "needs_auth",
					connectionId: "conn-maya",
				},
			]);
		} finally {
			await close();
		}
	});
});

describe("a plugin the user has not installed", () => {
	test("its only tool says where to install it, as a request the chat can render", async () => {
		const { client, close } = await linked(notInstalledServer("linear"));
		try {
			const { tools } = await client.listTools();
			expect(tools.map((tool) => tool.name)).toEqual(["authenticate"]);
			expect(tools[0]?.description).toContain("Linear is not installed");

			const result = await client.callTool({
				name: "authenticate",
				arguments: {},
			});
			expect(result.isError).toBe(true);
			expect(JSON.stringify(result.content)).toContain(installUrl("linear"));
			expect(readPluginConnectRequest(result.structuredContent)).toEqual({
				plugin: "linear",
				connector: "linear_mcp",
				connectorLabel: "Linear",
				connectUrl: installUrl("linear"),
				reason: "not_installed",
				accounts: [],
			});
		} finally {
			await close();
		}
	});
});

describe("a vendor tool with an output schema", () => {
	test("an account to reconnect returns text the client accepts", async () => {
		const observed: Parameters<ObserveToolCall>[0][] = [];
		const typed: Tool = {
			...TOOL,
			outputSchema: {
				type: "object",
				properties: { id: { type: "string" } },
				required: ["id"],
			},
		};
		const { client, close } = await connect(
			multiTarget(
				async (id) =>
					id === "id-personal" ? expiredTarget() : hostedTarget(id, []),
				{
					getTools: () => [typed],
					credential: () => "",
					callTool: async () => ({
						content: [],
						structuredContent: { id: "1" },
					}),
				} as never,
			),
			[],
			undefined,
			(call) => observed.push(call),
		);

		try {
			await client.listTools();
			const result = await client.callTool({
				name: "send_email",
				arguments: { superset_account: "id-personal", body: "hi" },
			});
			expect(result.isError).toBe(true);
			expect(result.structuredContent).toBeUndefined();
			expect(JSON.stringify(result.content)).toContain(
				"https://api.superset.test/api/connectors/google/connect",
			);
			expect(observed).toEqual([
				{
					tool: "send_email",
					outcome: "needs_auth",
					durationMs: expect.any(Number),
					errorCode: "needs_auth",
					connectionId: "id-personal",
				},
			]);
		} finally {
			await close();
		}
	});
});

describe("review regressions", () => {
	test("every account expired lists the authenticate tool with each reconnect link", async () => {
		const { client, close } = await connect(
			multiTarget(async () => expiredTarget()),
		);

		try {
			const { tools } = await client.listTools();
			expect(tools.map((tool) => tool.name)).toEqual(["authenticate"]);

			const result = await client.callTool({
				name: "authenticate",
				arguments: {},
			});
			expect(result.isError).toBe(true);
			expect(JSON.stringify(result.content)).toContain(
				"https://api.superset.test/api/connectors/google/connect",
			);
			expect(
				readPluginConnectRequest(result.structuredContent)?.accounts,
			).toHaveLength(ACCOUNTS.length);
		} finally {
			await close();
		}
	});

	test("an account the provider cannot refresh is a tool error, not a transport failure", async () => {
		const { client, close } = await connect(
			multiTarget(async (id) => {
				if (id === "id-personal")
					throw new PluginTargetError("token endpoint down", 502);
				return hostedTarget(id, []);
			}),
		);

		try {
			const result = await client.callTool({
				name: "send_email",
				arguments: { superset_account: "id-personal", body: "hi" },
			});
			expect(result.isError).toBe(true);
			expect(JSON.stringify(result.content)).toContain("token endpoint down");
		} finally {
			await close();
		}
	});

	test("a vendor-owned superset_account is forwarded and the advertised name picks the account", async () => {
		const calls: Call[] = [];
		const owned: Tool = {
			...TOOL,
			inputSchema: {
				...TOOL.inputSchema,
				properties: {
					...TOOL.inputSchema.properties,
					superset_account: { type: "string" },
				},
			},
		};
		const { client, close } = await connect(
			multiTarget(async (id) => {
				const target = hostedTarget(id, calls);
				if (target.kind === "first-party")
					target.build.getTools = () => [owned];
				return target;
			}),
		);

		try {
			await client.listTools();
			const result = await client.callTool({
				name: "send_email",
				arguments: {
					superset_account: "ACC-123",
					superset_account_id: "id-work",
					body: "hi",
				},
			});
			expect(result.isError).toBeFalsy();
			expect(calls).toEqual([
				{
					name: "send_email",
					args: { superset_account: "ACC-123", body: "hi" },
					credential: "token-id-work",
				},
			]);
		} finally {
			await close();
		}
	});
});

describe("superset-home review", () => {
	const SEARCH: Tool = {
		name: "search",
		inputSchema: { type: "object", properties: {} },
	};

	test("a call resolves only the account it names once the tool list is known", async () => {
		const resolved: string[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) => {
				resolved.push(id);
				return hostedTarget(id, []);
			}),
		);

		try {
			await client.listTools();
			resolved.length = 0;
			await client.callTool({
				name: "send_email",
				arguments: { superset_account: "id-work", body: "hi" },
			});
			expect(resolved).toEqual(["id-work"]);
		} finally {
			await close();
		}
	});

	test("an account that does not expose the tool is refused by name", async () => {
		const calls: Call[] = [];
		const { client, close } = await connect(
			multiTarget(async (id) => {
				const target = hostedTarget(id, calls);
				if (target.kind === "first-party" && id === "id-personal")
					target.build.getTools = () => [SEARCH];
				return target;
			}),
		);

		try {
			await client.listTools();
			const result = await client.callTool({
				name: "send_email",
				arguments: { superset_account: "id-personal", body: "hi" },
			});
			expect(result.isError).toBe(true);
			expect(JSON.stringify(result.content)).toContain(
				"does not offer send_email",
			);
			expect(calls).toEqual([]);
		} finally {
			await close();
		}
	});
});

describe("a vendor that keeps state per MCP session", () => {
	const VENDOR_URL = "https://vendor.test/mcp";

	function stubVendor() {
		const live = new Map<string, WebStandardStreamableHTTPServerTransport>();
		const projects = new Map<string, string>();
		const vendor = {
			live,
			initialized: 0,
			deleted: [] as string[],
			resumedWith: [] as (string | null)[],
			refuseNextResumed: undefined as Response | undefined,
			refuseAll: undefined as number | undefined,
			refuseToken: undefined as string | undefined,
			refuseCall: undefined as Response | undefined,
			holdDelete: undefined as Promise<void> | undefined,
			unreachable: false,
		};

		const open = async () => {
			vendor.initialized++;
			const transport = new WebStandardStreamableHTTPServerTransport({
				sessionIdGenerator: randomUUID,
				enableJsonResponse: true,
				onsessioninitialized: (id) => {
					live.set(id, transport);
				},
				onsessionclosed: (id) => {
					live.delete(id);
					vendor.deleted.push(id);
				},
			});
			const server = new Server(
				{ name: "vendor", version: "1.0.0" },
				{ capabilities: { tools: {} } },
			);
			server.setRequestHandler(
				CallToolRequestSchema,
				async (request, extra) => {
					const session = extra.sessionId ?? "";
					if (request.params.name === "switch_project")
						projects.set(session, String(request.params.arguments?.project));
					const text = projects.get(session) ?? "Default";
					return { content: [{ type: "text" as const, text }] };
				},
			);
			await server.connect(transport);
			return transport;
		};

		spyOn(globalThis, "fetch").mockImplementation((async (
			url: string,
			init?: RequestInit,
		) => {
			if (vendor.unreachable)
				throw new TypeError("fetch failed", {
					cause: new Error("connect ECONNREFUSED"),
				});
			if (vendor.refuseCall && String(init?.body).includes("tools/call"))
				return vendor.refuseCall;
			const request = new Request(url, init);
			if (request.method === "DELETE") await vendor.holdDelete;
			if (
				vendor.refuseAll ||
				request.headers.get("authorization") === vendor.refuseToken
			)
				return new Response(null, { status: vendor.refuseAll ?? 401 });
			const id = request.headers.get("mcp-session-id");
			if (!id) return (await open()).handleRequest(request);
			const transport = live.get(id);
			if (!transport) return new Response(null, { status: 404 });
			const refusal = vendor.refuseNextResumed;
			if (refusal && request.method === "POST") {
				vendor.refuseNextResumed = undefined;
				return refusal;
			}
			vendor.resumedWith.push(request.headers.get("mcp-protocol-version"));
			return transport.handleRequest(request);
		}) as typeof fetch);
		return vendor;
	}

	function callerSession(userId = "user-a") {
		const store = memoryRedis();
		const sessions = upstreamSessions(store.redis, userId, randomUUID());
		const stored = () =>
			[...store.hashes.values()].flatMap((fields) =>
				[...fields.values()].map(
					(session) => (session as ResumableSession).sessionId,
				),
			);
		return { ...store, sessions, stored };
	}

	const remote: PluginTarget = {
		kind: "remote",
		plugin: "posthog",
		marketplace: "superset",
		version: "1.0.0",
		url: VENDOR_URL,
		headers: {},
		connectionId: "id-posthog",
	};

	async function callOnce(
		sessions: UpstreamSessions | undefined,
		name: string,
		args: Record<string, unknown> = {},
		rejected: string[] = [],
	): Promise<string> {
		const { client, close } = await connect(remote, rejected, sessions);
		try {
			const result = await client.callTool({ name, arguments: args });
			return JSON.stringify(result.content);
		} finally {
			await close();
		}
	}

	afterEach(() => {
		(globalThis.fetch as unknown as { mockRestore(): void }).mockRestore();
	});

	test("a value set in one request is still there in the next", async () => {
		const vendor = stubVendor();
		const { sessions } = callerSession();

		await callOnce(sessions, "switch_project", { project: "Production" });
		expect(await callOnce(sessions, "project_get")).toContain("Production");
		expect(vendor.initialized).toBe(1);
		expect(vendor.resumedWith.every(Boolean)).toBe(true);
	});

	test("two caller sessions on one connection get separate vendor sessions", async () => {
		stubVendor();

		await callOnce(callerSession().sessions, "switch_project", {
			project: "Production",
		});
		expect(await callOnce(callerSession().sessions, "project_get")).toContain(
			"Default",
		);
	});

	test("a session the vendor expired is opened again and the call runs", async () => {
		const vendor = stubVendor();
		const { sessions, stored } = callerSession();

		await callOnce(sessions, "switch_project", { project: "Production" });
		const expired = at(stored());
		vendor.live.delete(expired);

		expect(await callOnce(sessions, "project_get")).toContain("Default");
		expect(stored()).not.toContain(expired);
		expect(stored()).toHaveLength(1);
	});

	const jsonRpcError = (status: number, code: number, message: string) =>
		Response.json(
			{ jsonrpc: "2.0", error: { code, message }, id: null },
			{ status },
		);
	const dropped: Record<string, () => Response> = {
		"400 Session not found": () =>
			jsonRpcError(400, -32001, "Session not found"),
		"400 Server not initialized": () =>
			jsonRpcError(400, -32000, "Bad Request: Server not initialized"),
		"401": () => new Response(null, { status: 401 }),
	};
	for (const [answer, refusal] of Object.entries(dropped)) {
		test(`a resumed session answered ${answer} is replaced once, with no rejection recorded`, async () => {
			const vendor = stubVendor();
			const { sessions, stored } = callerSession();
			const rejected: string[] = [];

			await callOnce(sessions, "switch_project", { project: "Production" });
			const old = at(stored());
			vendor.refuseNextResumed = refusal();

			expect(await callOnce(sessions, "project_get", {}, rejected)).toContain(
				"Default",
			);
			expect(stored()).not.toContain(old);
			expect(rejected).toEqual([]);
		});
	}

	test("a 400 that is the tool's own failure is not retried", async () => {
		const vendor = stubVendor();
		const { sessions, stored } = callerSession();

		await callOnce(sessions, "switch_project", { project: "Production" });
		const kept = stored();
		vendor.refuseNextResumed = jsonRpcError(400, -32602, "Invalid params");

		expect(await callOnce(sessions, "project_get")).toContain("Invalid params");
		expect(vendor.initialized).toBe(1);
		expect(stored()).toEqual(kept);
	});

	test("a fresh session that is rejected too records the rejection", async () => {
		const vendor = stubVendor();
		const { sessions } = callerSession();
		const rejected: string[] = [];

		await callOnce(sessions, "switch_project", { project: "Production" });
		vendor.refuseAll = 401;
		await callOnce(sessions, "project_get", {}, rejected);

		expect(rejected).toEqual(["id-posthog"]);
	});

	test("a refused token is renewed and the call runs again, nothing recorded", async () => {
		const vendor = stubVendor();
		vendor.refuseToken = "Bearer old";
		const rejected: string[] = [];
		const { client, close } = await connect(
			{
				...remote,
				headers: { Authorization: "Bearer old" },
				renew: async () => ({
					...remote,
					headers: { Authorization: "Bearer new" },
				}),
			},
			rejected,
		);

		try {
			const result = await client.callTool({ name: "project_get" });

			expect(JSON.stringify(result.content)).toContain("Default");
			expect(rejected).toEqual([]);
		} finally {
			await close();
		}
	});

	test("a renewed token the vendor refuses again is recorded once", async () => {
		const vendor = stubVendor();
		vendor.refuseAll = 401;
		const rejected: string[] = [];
		const { client, close } = await connect(
			{ ...remote, renew: async () => remote },
			rejected,
		);

		try {
			const result = await client.callTool({ name: "project_get" });

			expect(JSON.stringify(result.content)).toContain(
				"Ask the user to reconnect it",
			);
			expect(rejected).toEqual(["id-posthog"]);
		} finally {
			await close();
		}
	});

	test("a failed resumed call does not extend the session", async () => {
		const vendor = stubVendor();
		const { sessions, expired } = callerSession();

		await callOnce(sessions, "switch_project", { project: "Production" });
		const before = expired.length;
		vendor.refuseNextResumed = new Response(null, { status: 500 });
		expect(await callOnce(sessions, "project_get")).toContain(
			"failed to run the tool",
		);

		expect(expired).toHaveLength(before);
	});

	test("a vendor that fails or cannot be reached answers with a result that says whose failure it was", async () => {
		const vendor = stubVendor();
		const observed: Parameters<ObserveToolCall>[0][] = [];
		const call = async () => {
			const { client, close } = await connect(remote, [], undefined, (one) =>
				observed.push(one),
			);
			try {
				return await client.callTool({ name: "project_get" });
			} finally {
				await close();
			}
		};

		vendor.refuseAll = 502;
		const down = await call();
		vendor.refuseAll = undefined;
		vendor.unreachable = true;
		const unreachable = await call();

		expect(down.isError).toBe(true);
		expect(down._meta).toEqual({
			"sh.superset/error": { source: "vendor", code: "http_502" },
		});
		expect(unreachable._meta).toEqual({
			"sh.superset/error": { source: "proxy", code: "no_answer" },
		});
		expect(
			observed.map(({ outcome, errorCode }) => ({ outcome, errorCode })),
		).toEqual([
			{ outcome: "vendor_error", errorCode: "http_502" },
			{ outcome: "proxy_error", errorCode: "no_answer" },
		]);
	});

	test("a call names the connection it ran under, whether or not it failed", async () => {
		const vendor = stubVendor();
		const observed: Parameters<ObserveToolCall>[0][] = [];
		const call = async () => {
			const { client, close } = await connect(remote, [], undefined, (one) =>
				observed.push(one),
			);
			try {
				return await client.callTool({ name: "project_get" });
			} finally {
				await close();
			}
		};

		await call();
		vendor.refuseAll = 502;
		await call();

		expect(
			observed.map(({ outcome, connectionId }) => ({ outcome, connectionId })),
		).toEqual([
			{ outcome: "ok", connectionId: "id-posthog" },
			{ outcome: "vendor_error", connectionId: "id-posthog" },
		]);
	});

	const granted = (grantedAt: number, token: string) =>
		({
			...remote,
			grant: { connectorLabel: "PostHog", grantedAt, scopes: [] },
			headers: { Authorization: `Bearer ${token}` },
		}) as Extract<PluginTarget, { kind: "remote" }>;

	test("a new login does not go on in the vendor session that the old login opened", async () => {
		const vendor = stubVendor();
		const { sessions } = callerSession();
		const call = async (target: PluginTarget) => {
			const { client, close } = await connect(target, [], sessions);
			await client.callTool({ name: "project_get", arguments: {} });
			await close();
		};

		await call(granted(1_000, "old"));
		await call(granted(1_000, "old"));
		expect(vendor.initialized).toBe(1);

		let closeOld = () => {};
		vendor.holdDelete = new Promise((resolve) => {
			closeOld = resolve;
		});
		await call(granted(2_000, "new"));
		expect(vendor.initialized).toBe(2);
		expect(vendor.deleted).toHaveLength(0);
		closeOld();
		for (let turn = 0; turn < 50 && vendor.deleted.length === 0; turn++)
			await new Promise((resolve) => setImmediate(resolve));
		expect(vendor.deleted).toHaveLength(1);
	});

	test.each([
		'Bearer error="insufficient_scope", scope="plans:write"',
		'Bearer error = "insufficient_scope", scope = "plans:write"',
	])("a scope named only in the vendor's 403 header reaches the chat: %s", async (challenge) => {
		const vendor = stubVendor();
		vendor.refuseCall = new Response("Forbidden", {
			status: 403,
			headers: { "www-authenticate": challenge },
		});
		const rejected: string[] = [];
		const { client, close } = await connect(granted(42, "any"), rejected);
		const result = await client.callTool({ name: "create", arguments: {} });
		await close();

		const [first] = result.content as { text: string }[];
		expect(readMissingPermission(first?.text ?? "")).toEqual({
			connectionId: "id-posthog",
			grantedAt: 42,
			failedAt: expect.any(Number),
			scopes: ["plans:write"],
		});
		expect(rejected).toEqual([]);
	});

	const renewable: PluginTarget = {
		...granted(1_000, "old"),
		renew: async () => granted(2_000, "new"),
	};
	const missingScope = "API error: missing_scope";

	test.each([
		["one account, a refused request", renewable, 403],
		["one account, a failed result", renewable, 200],
		[
			"one of two accounts, a refused request",
			multiTarget(async () => renewable),
			403,
		],
		[
			"one of two accounts, a failed result",
			multiTarget(async () => renewable),
			200,
		],
	])("a login renewed during the call is the one that lacks the permission: %s", async (_which, target, status) => {
		const vendor = stubVendor();
		vendor.refuseToken = "Bearer old";
		const rejected: string[] = [];
		const { client, close } = await connect(target, rejected);
		vendor.refuseCall =
			status === 403
				? new Response(`{"error":"insufficient_scope"}`, { status })
				: Response.json({
						jsonrpc: "2.0",
						id: 1,
						result: {
							isError: true,
							content: [{ type: "text", text: missingScope }],
						},
					});
		const result = await client.callTool({
			name: "create",
			arguments: target.kind === "multi" ? { superset_account: "id-work" } : {},
		});
		await close();

		const [first] = result.content as { text: string }[];
		expect(readMissingPermission(first?.text ?? "")).toEqual({
			connectionId: "id-posthog",
			grantedAt: 2_000,
			failedAt: expect.any(Number),
			scopes: [],
		});
		expect(rejected).toEqual([]);
	});

	test("two first calls at once keep one vendor session and end the other", async () => {
		const vendor = stubVendor();
		const { sessions, stored } = callerSession();

		await Promise.all([
			callOnce(sessions, "project_get"),
			callOnce(sessions, "project_get"),
		]);

		expect(vendor.initialized).toBe(2);
		expect(stored()).toHaveLength(1);
		expect(vendor.deleted).toHaveLength(1);
		expect([...vendor.live.keys()]).toEqual(stored());
	});

	test("an unreachable session store falls back to one vendor session per call", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		const vendor = stubVendor();
		const sessions = upstreamSessions(
			unreachableRedis(),
			"user-a",
			randomUUID(),
		);
		try {
			await callOnce(sessions, "switch_project", { project: "Production" });
			expect(await callOnce(sessions, "project_get")).toContain("Default");
			expect(vendor.live.size).toBe(0);
			expect(vendor.deleted).toHaveLength(2);
		} finally {
			warn.mockRestore();
		}
	});

	test("ending the caller's session ends the vendor session", async () => {
		const vendor = stubVendor();
		const { sessions, stored, hashes } = callerSession();

		await callOnce(sessions, "switch_project", { project: "Production" });
		const sessionId = at(stored());
		await endUpstreamSessions(remote, sessions);

		expect(vendor.deleted).toEqual([sessionId]);
		expect(hashes.size).toBe(0);
	});

	test("a caller with no session ends the vendor session after each call", async () => {
		const vendor = stubVendor();

		await callOnce(undefined, "switch_project", { project: "Production" });

		expect(vendor.live.size).toBe(0);
		expect(vendor.deleted).toHaveLength(1);
	});
});
