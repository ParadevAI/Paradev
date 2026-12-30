import { getI18nInstance, preloadServerLocale } from "@superset/i18n/server";
import {
	AGENT_ATTENTION_REASONS,
	agentAttentionMessage,
} from "@superset/shared/agent-attention";
import { reportAgentAttention } from "@superset/trpc/lib/push";
import { z } from "zod";

const bodySchema = z.object({
	reason: z.enum(AGENT_ATTENTION_REASONS),
	terminalId: z.string().min(1).max(200),
	agentId: z.string().max(200).optional(),
});

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ workspaceId: string }> },
): Promise<Response> {
	const { workspaceId } = await params;
	const presented = request.headers
		.get("authorization")
		?.replace(/^Bearer\s+/i, "");
	if (!presented || !/^[0-9a-f-]{36}$/i.test(workspaceId)) {
		return Response.json({ error: "unauthorized" }, { status: 401 });
	}
	const parsed = bodySchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) {
		return Response.json({ error: "invalid body" }, { status: 400 });
	}
	const outcome = await reportAgentAttention({
		workspaceId,
		presentedSecret: presented,
		report: parsed.data,
		bodyFor: async (locale) => {
			await preloadServerLocale(locale);
			return getI18nInstance(locale)._(agentAttentionMessage(parsed.data));
		},
	});
	if (outcome === "unauthorized") {
		return Response.json({ error: "unauthorized" }, { status: 401 });
	}
	if (outcome === "unknown") {
		return Response.json({ error: "unknown workspace" }, { status: 404 });
	}
	return Response.json({ ok: true });
}
