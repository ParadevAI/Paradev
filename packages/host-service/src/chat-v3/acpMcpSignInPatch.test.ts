import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const packageJson = createRequire(import.meta.url).resolve(
	"@agentclientprotocol/claude-agent-acp/package.json",
);
const { ClaudeAcpAgent } = await import(
	join(dirname(packageJson), "dist/v1/acp-agent.js")
);

function chatWithServerToSignIn() {
	const links: string[] = [];
	let started = 0;
	const query = {
		mcpServerStatus: async () => [{ name: "linear", status: "needs-auth" }],
		reconnectMcpServer: async () => {
			throw new Error("Server status: needs-auth");
		},
		mcpAuthenticate: async (server: string) => ({
			requiresUserAction: true,
			authUrl: `https://auth.example/${server}/${++started}`,
		}),
	};
	const agent = Object.assign(Object.create(ClaudeAcpAgent.prototype), {
		clientCapabilities: { elicitation: { url: {} } },
		logger: { log() {}, error() {} },
		client: {
			createElicitation: ({ url }: { url: string }) => {
				links.push(url);
				return new Promise(() => {});
			},
			completeElicitation: async () => {},
		},
		sessions: {
			s1: {
				query,
				abortController: new AbortController(),
				cancelled: false,
				creationParams: { mcpServers: [] },
			},
		},
	});
	const close = () => agent.sessions.s1.abortController.abort();
	return { agent, query, links, close };
}

// Guards the bun patch on claude-agent-acp (patches/README.md). It is keyed to
// an exact version, so a bump drops it silently. Do NOT delete these tests.
describe("claude-agent-acp MCP sign-in patch", () => {
	test("a reconnect starts sign-in for a server from Claude Code's own config", async () => {
		const { agent, query, links, close } = chatWithServerToSignIn();
		const command = agent.localCommandMarkdown({
			sessionId: "s1",
			prompt: [{ type: "text", text: "/mcp reconnect linear" }],
		});
		await command.produce(query, new AbortController().signal, "");
		command.afterDelivery();
		await Bun.sleep(0);
		expect(links).toHaveLength(1);
		close();
	});

	test("a sign-in answers with a new link each time and asks nothing in the chat", async () => {
		const { agent, links, close } = chatWithServerToSignIn();
		const signIn = () => agent.mcpSignIn({ sessionId: "s1", server: "linear" });
		expect(await signIn()).toEqual({ url: "https://auth.example/linear/1" });
		expect(await signIn()).toEqual({ url: "https://auth.example/linear/2" });
		expect(links).toEqual([]);
		close();
	});

	test("reports the status of each server", async () => {
		const { agent } = chatWithServerToSignIn();
		expect(await agent.mcpStatus({ sessionId: "s1" })).toEqual({
			servers: [{ name: "linear", status: "needs-auth" }],
		});
	});
});
