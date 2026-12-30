import { expect, test } from "bun:test";
import type { AgentLifecycleEventType, EventBus } from "../../events";
import { startSandboxAgentAttentionReporter } from "./sandbox-agent-attention";

type Listener = Parameters<EventBus["onAgentLifecycle"]>[0];

function harness() {
	let listener: Listener = () => {};
	const sent: { url: string; auth: string | null; body: unknown }[] = [];
	startSandboxAgentAttentionReporter({
		apiUrl: "http://api",
		workspaceId: "w",
		hostSecret: "secret",
		settleMs: 1,
		eventBus: {
			onAgentLifecycle: (added) => {
				listener = added;
				return () => {};
			},
		},
		post: (async (url: string, init: RequestInit) => {
			sent.push({
				url,
				auth: new Headers(init.headers).get("authorization"),
				body: JSON.parse(String(init.body)),
			});
			return new Response("{}");
		}) as unknown as typeof fetch,
	});
	const emit = (terminalId: string, eventType: AgentLifecycleEventType) =>
		listener({
			workspaceId: "w",
			terminalId,
			eventType,
			agent: { agentId: "claude" },
			occurredAt: 0,
		});
	const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
	return { emit, sent, settle };
}

test("each session reports why it wants the user, whatever the other sessions do", async () => {
	const { emit, sent, settle } = harness();
	emit("a", "Start");
	emit("b", "Stop");
	emit("c", "Failed");
	emit("d", "PermissionRequest");
	await settle();
	expect(sent.map(({ body }) => body)).toEqual([
		{ reason: "finished", terminalId: "b", agentId: "claude" },
		{ reason: "failed", terminalId: "c", agentId: "claude" },
		{ reason: "needs_input", terminalId: "d", agentId: "claude" },
	]);
	expect(sent[0]).toMatchObject({
		url: "http://api/api/cloud-workspaces/w/agent-attention",
		auth: "Bearer secret",
	});
});

test("an agent that goes straight back to work reports nothing", async () => {
	const { emit, sent, settle } = harness();
	emit("a", "Stop");
	emit("a", "Start");
	await settle();
	expect(sent).toEqual([]);
});
