import { z } from "zod";

export const PLUGIN_CONNECT_REQUEST_KEY = "paradevConnectRequest";

export const pluginConnectReasonSchema = z.enum([
	"not_installed",
	"disabled",
	"not_connected",
	"expired",
	"rejected",
]);
export type PluginConnectReason = z.infer<typeof pluginConnectReasonSchema>;

export const pluginConnectAccountSchema = z.object({
	connectionId: z.string().optional(),
	label: z.string(),
	connectUrl: z.string().nullable(),
});

export const pluginConnectRequestSchema = z.object({
	plugin: z.string(),
	marketplace: z.string().optional(),
	connector: z.string().nullable(),
	connectorLabel: z.string(),
	connectUrl: z.string().nullable(),
	reason: pluginConnectReasonSchema,
	accounts: z.array(pluginConnectAccountSchema).default([]),
});
export type PluginConnectRequest = z.infer<typeof pluginConnectRequestSchema>;

export function pluginConnectStructuredContent(request: PluginConnectRequest): {
	[PLUGIN_CONNECT_REQUEST_KEY]: PluginConnectRequest;
} {
	return { [PLUGIN_CONNECT_REQUEST_KEY]: request };
}

export function readPluginConnectRequest(
	structuredContent: unknown,
): PluginConnectRequest | null {
	if (!structuredContent || typeof structuredContent !== "object") return null;
	const parsed = pluginConnectRequestSchema.safeParse(
		(structuredContent as Record<string, unknown>)[PLUGIN_CONNECT_REQUEST_KEY],
	);
	return parsed.success ? parsed.data : null;
}
