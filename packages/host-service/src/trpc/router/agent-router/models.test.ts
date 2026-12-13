import { expect, test } from "bun:test";
import {
	AGENT_ROUTER_URL,
	ORGANIZATION_HEADER,
} from "@superset/shared/constants";
import { listRouterModels } from "./models";

const ORG = "33333333-2222-4333-8444-555555555555";

function answering(body: unknown, asked: string[] = []) {
	return (async (url: string, init?: RequestInit) => {
		asked.push(`${url} ${new Headers(init?.headers).get(ORGANIZATION_HEADER)}`);
		return Response.json(body);
	}) as unknown as typeof fetch;
}

test("lists the Claude releases the router returns for the person's account", async () => {
	const asked: string[] = [];
	const fetcher = answering(
		{
			data: [
				{ id: "claude-fable-5-2", display_name: "Claude Fable 5.2" },
				{ id: "claude-opus-4-5-20251101", display_name: "Claude Opus 4.5" },
				{ id: "claude-next" },
			],
			has_more: false,
		},
		asked,
	);

	const catalog = await listRouterModels(
		{ organizationId: ORG, fetch: fetcher },
		"claude",
	);

	expect(asked).toEqual([
		`${AGENT_ROUTER_URL}/claude/v1/models?limit=1000 ${ORG}`,
	]);
	expect(catalog).toEqual({
		availability: "reported",
		models: [
			{ id: "claude-fable-5-2", label: "Fable 5.2" },
			{ id: "claude-opus-4-5-20251101", label: "Opus 4.5" },
			{ id: "claude-next", label: "claude-next" },
		],
	});
});

test("fails when the router's answer is not a model list", async () => {
	await expect(
		listRouterModels(
			{ organizationId: ORG, fetch: answering({ models: [] }) },
			"claude",
		),
	).rejects.toThrow();
});
