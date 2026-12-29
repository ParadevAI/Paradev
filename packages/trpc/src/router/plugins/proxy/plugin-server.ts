import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
	CallToolRequestSchema,
	type CallToolResult,
	ListToolsRequestSchema,
	type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { getPluginByName, pluginConnectorSlug } from "@superset/shared/plugins";
import {
	type PluginConnectRequest,
	pluginConnectStructuredContent,
} from "@superset/shared/plugins/connect-request";
import { markNeedsReauth } from "../../../lib/connectors/refresh";
import type { PluginToolOutcome } from "../../../lib/plugin-activation";
import type { AccountRef } from "./account-argument";
import {
	accountArgName,
	accountInstructions,
	accountLabel,
	chooseAccount,
	hasAccountArgument,
	toolProperties,
	withAccountArgument,
	withoutStaleAccountArgument,
} from "./account-argument";
import { vendorResult } from "./missing-permission";
import {
	installUrl,
	type PluginTarget,
	PluginTargetError,
	targetKey,
} from "./resolve-target";
import {
	type AuthErrorCode,
	type ErrorSource,
	keepTag,
	resultErrorCode,
	resultOutcome,
	taggedErrorResult,
	thrownOutcome,
	thrownTag,
	upstreamFailure,
} from "./tool-outcome";
import { forgetUpstreamTools, upstreamTools } from "./upstream-catalog";
import { callUpstream, upstreamClient } from "./upstream-client";
import type { UpstreamSessions } from "./upstream-sessions";

function authenticateTool(problem: string): Tool {
	return {
		name: "authenticate",
		description: `${problem}. Call this to get a link for the user; the plugin's real tools appear once they finish.`,
		inputSchema: { type: "object" as const, properties: {} },
		annotations: { readOnlyHint: true },
	};
}

function bare(name: string, version: string): Server {
	return new Server({ name, version }, { capabilities: { tools: {} } });
}

export type ObserveToolCall = (call: {
	tool: string;
	outcome: PluginToolOutcome;
	durationMs: number;
	errorCode?: string;
	connectionId?: string;
}) => void;

type SdkCallToolHandler = Parameters<
	typeof Server.prototype.setRequestHandler<typeof CallToolRequestSchema>
>[1];
type CallToolHandler = (
	request: Parameters<SdkCallToolHandler>[0],
	extra: Parameters<SdkCallToolHandler>[1],
	runsUnder: (connectionId: string) => void,
) => Promise<CallToolResult>;

function handleToolCalls(
	server: Server,
	observe: ObserveToolCall | undefined,
	handler: CallToolHandler,
): void {
	server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
		const tool = request.params.name;
		const startedAt = performance.now();
		let connectionId: string | undefined;
		const report = (outcome: PluginToolOutcome, errorCode?: string) =>
			observe?.({
				tool,
				outcome,
				durationMs: Math.round(performance.now() - startedAt),
				...(errorCode ? { errorCode } : {}),
				...(connectionId ? { connectionId } : {}),
			});
		let result: CallToolResult;
		try {
			result = await handler(request, extra, (id) => {
				connectionId = id;
			});
		} catch (error) {
			if (extra.signal.aborted) report("cancelled");
			else report(thrownOutcome(error), thrownTag(error)?.code);
			throw error;
		}
		if (extra.signal.aborted) report("cancelled");
		else report(resultOutcome(result), resultErrorCode(result));
		return result;
	});
}

// A vendor tool may declare an outputSchema, and clients validate
// structuredContent against it even on errors, so only `authenticate`,
// which we define, carries the connect request.
function connectRequiredResult(
	tool: string,
	request: PluginConnectRequest,
	text: string,
): CallToolResult {
	const result = authResult(
		text,
		request.reason === "rejected" ? "credential_rejected" : "needs_auth",
	);
	if (tool === "authenticate") {
		result.structuredContent = pluginConnectStructuredContent(request);
	}
	return result;
}

function authResult(text: string, code: AuthErrorCode): CallToolResult {
	return taggedErrorResult(text, "auth", code);
}

function rejectedResult(text: string): CallToolResult {
	return authResult(text, "credential_rejected");
}

function needsAuthServer(
	target: Extract<PluginTarget, { kind: "needs-auth" }>,
	observe: ObserveToolCall | undefined,
): Server {
	const server = bare(target.plugin, "0.0.0");
	const detail = target.reason ? ` (${target.reason})` : "";
	const tool = authenticateTool(
		`${target.connector} is not connected${detail}`,
	);

	server.setRequestHandler(ListToolsRequestSchema, async () => ({
		tools: [tool],
	}));
	handleToolCalls(server, observe, async (request, _extra, runsUnder) => {
		if (target.account) runsUnder(target.account.connectionId);
		return connectRequiredResult(
			request.params.name,
			{
				plugin: target.plugin,
				marketplace: target.marketplace,
				connector: target.connector,
				connectorLabel: target.connectorLabel,
				connectUrl: target.connectUrl,
				reason: target.cause,
				accounts: target.account
					? [
							{
								connectionId: target.account.connectionId,
								label: accountLabel(target.account),
								connectUrl: target.connectUrl,
							},
						]
					: [],
			},
			`Ask the user to open ${target.connectUrl} and authorize ${target.connector}, then retry.`,
		);
	});
	return server;
}

/** A plugin the user has not installed: its one tool says where to install it. */
export function notInstalledServer(plugin: string): Server {
	const server = bare(plugin, "0.0.0");
	const label = getPluginByName(plugin)?.interface.displayName ?? plugin;
	const link = installUrl(plugin);
	const tool = authenticateTool(`${label} is not installed`);

	server.setRequestHandler(ListToolsRequestSchema, async () => ({
		tools: [tool],
	}));
	handleToolCalls(server, undefined, async (request) =>
		connectRequiredResult(
			request.params.name,
			{
				plugin,
				connector: pluginConnectorSlug(plugin) ?? null,
				connectorLabel: label,
				connectUrl: link,
				reason: "not_installed",
				accounts: [],
			},
			`Ask the user to install ${label} at ${link}, then retry.`,
		),
	);
	return server;
}

function firstPartyServer(
	target: Extract<PluginTarget, { kind: "first-party" }>,
	recordRejection: RecordRejection,
	observe: ObserveToolCall | undefined,
): Server {
	const server = bare(target.plugin, target.version);

	server.setRequestHandler(ListToolsRequestSchema, async () => ({
		tools: target.build.getTools(),
	}));
	handleToolCalls(server, observe, async (request, _extra, runsUnder) => {
		runsUnder(target.connectionId);
		const checked = withoutStaleAccountArgument(
			request.params.arguments ?? {},
			accountNames(target),
			toolProperties(target.build.getTools(), request.params.name),
		);
		if (!checked.ok)
			return errorResult(checked.message, "tool", "invalid_account_argument");
		try {
			return await withRenewal(target, recordRejection, async (held) =>
				vendorResult(
					held,
					await held.build.callTool(
						request.params.name,
						checked.args,
						held.build.credential(held.secrets),
					),
				),
			);
		} catch (error) {
			if (!credentialRejected(error)) throw error;
			return rejectedResult(
				`${target.plugin} rejected this account's credential. Ask the user to reconnect it, then retry.`,
			);
		}
	});
	return server;
}

function remoteServer(
	target: Extract<PluginTarget, { kind: "remote" }>,
	recordRejection: RecordRejection,
	sessions: UpstreamSessions | undefined,
	observe: ObserveToolCall | undefined,
): Server {
	const server = bare(target.plugin, target.version);

	// Resolved inside the handler, not while building the server: the route
	// rebuilds this per request, so fetching eagerly made a tools/call open one
	// upstream session for a tool list nothing would read, then a second to
	// make the call.
	server.setRequestHandler(ListToolsRequestSchema, async () =>
		withRenewal(target, recordRejection, async (held) => ({
			tools: await upstreamTools(held.connectionId, held.plugin, held),
		})),
	);
	handleToolCalls(server, observe, async (request, extra, runsUnder) => {
		runsUnder(target.connectionId);
		const args = request.params.arguments ?? {};
		const checked = withoutStaleAccountArgument(
			args,
			accountNames(target),
			hasAccountArgument(args)
				? await vendorProperties(target, request.params.name)
				: new Set(),
		);
		if (!checked.ok)
			return errorResult(checked.message, "tool", "invalid_account_argument");
		try {
			return await withRenewal(target, recordRejection, (held) =>
				orUpstreamFailure(held, extra.signal, async () =>
					vendorResult(
						held,
						await callUpstream(
							held,
							{ ...request.params, arguments: checked.args },
							extra.signal,
							sessions,
						),
					),
				),
			);
		} catch (error) {
			if (credentialRejected(error))
				return rejectedResult(
					`${target.plugin} rejected this account's credential. Ask the user to reconnect it, then retry.`,
				);
			if (extra.signal.aborted) throw error;
			return upstreamFailure(target.plugin, error);
		}
	});
	return server;
}

const LIST_TIMEOUT_MS = 10_000;
const LAYOUT_TTL_MS = 5 * 60_000;

interface AccountLayout {
	argName: string;
	accountsByTool: Map<string, string[]>;
	at: number;
}

const layouts = new Map<string, AccountLayout>();

function layoutKey(target: Extract<PluginTarget, { kind: "multi" }>): string {
	return `${target.plugin}@${target.version}:${targetKey(target)}`;
}

function cachedLayout(
	target: Extract<PluginTarget, { kind: "multi" }>,
): AccountLayout | null {
	const layout = layouts.get(layoutKey(target));
	return layout && Date.now() - layout.at < LAYOUT_TTL_MS ? layout : null;
}

function rememberLayout(
	target: Extract<PluginTarget, { kind: "multi" }>,
	argName: string,
	accountsByTool: ReadonlyMap<string, readonly AccountRef[]>,
): AccountLayout {
	const now = Date.now();
	for (const [key, layout] of layouts) {
		if (now - layout.at >= LAYOUT_TTL_MS) layouts.delete(key);
	}
	const layout: AccountLayout = {
		argName,
		accountsByTool: new Map(
			[...accountsByTool].map(([tool, accounts]) => [
				tool,
				accounts.map((account) => account.connectionId),
			]),
		),
		at: now,
	};
	layouts.set(layoutKey(target), layout);
	return layout;
}

async function vendorProperties(
	target: Extract<PluginTarget, { kind: "remote" }>,
	tool: string,
): Promise<Set<string>> {
	try {
		return toolProperties(
			await upstreamTools(target.connectionId, target.plugin, target),
			tool,
		);
	} catch {
		return new Set();
	}
}

function accountNames(target: {
	connectionId: string;
	account?: AccountRef;
}): string[] {
	const account = target.account;
	return [
		target.connectionId,
		...(account
			? [account.userLabel, account.accountLabel, accountLabel(account)]
			: []),
	].filter((name): name is string => Boolean(name));
}

function credentialRejected(error: unknown): boolean {
	return (error as { code?: unknown } | null)?.code === 401;
}

type RecordRejection = (
	connectionId: string,
	storedAccessToken: string | undefined,
) => Promise<void>;

async function markRejected(
	connectionId: string,
	storedAccessToken: string | undefined,
): Promise<void> {
	forgetUpstreamTools(connectionId);
	await markNeedsReauth(
		connectionId,
		{ cause: "vendor_rejected" },
		storedAccessToken,
	);
}

type ConnectedTarget = Extract<
	PluginTarget,
	{ kind: "first-party" | "remote" }
>;

async function withRenewal<T extends ConnectedTarget, R>(
	target: T,
	recordRejection: RecordRejection,
	use: (held: T) => Promise<R>,
): Promise<R> {
	try {
		return await use(target);
	} catch (error) {
		if (!credentialRejected(error)) throw error;
		const renewed = target.kind === "remote" ? await target.renew?.() : null;
		if (renewed?.kind !== target.kind) {
			await recordRejection(target.connectionId, target.storedAccessToken);
			throw error;
		}
		const held = renewed as T;
		try {
			return await use(held);
		} catch (again) {
			if (credentialRejected(again))
				await recordRejection(held.connectionId, held.storedAccessToken);
			throw again;
		}
	}
}

/** Runs inside `withRenewal`, so it must throw a refused credential and not turn it into a result. */
async function orUpstreamFailure(
	held: ConnectedTarget,
	signal: AbortSignal,
	call: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
	try {
		return await call();
	} catch (error) {
		if (credentialRejected(error) || signal.aborted) throw error;
		return vendorResult(held, upstreamFailure(held.plugin, error));
	}
}

function errorResult(
	text: string,
	source: Exclude<ErrorSource, "auth">,
	code: string,
): CallToolResult {
	return taggedErrorResult(text, source, code);
}

function multiServer(
	target: Extract<PluginTarget, { kind: "multi" }>,
	recordRejection: RecordRejection,
	sessions: UpstreamSessions | undefined,
	observe: ObserveToolCall | undefined,
): Server {
	const server = new Server(
		{ name: target.plugin, version: target.version },
		{
			capabilities: { tools: {} },
			instructions: accountInstructions(target.connectorLabel, target.accounts),
		},
	);

	type AccountTools = Tool[] | "rejected" | "unknown";

	const listFor = async (account: AccountRef): Promise<AccountTools> => {
		try {
			const resolved = await target.resolve(account.connectionId);
			if (resolved.kind === "first-party") return resolved.build.getTools();
			if (resolved.kind === "remote") {
				return await withRenewal(resolved, recordRejection, (held) =>
					upstreamTools(held.connectionId, held.plugin, held),
				);
			}
			return "rejected";
		} catch (error) {
			return credentialRejected(error) ? "rejected" : "unknown";
		}
	};

	const reconnectAccounts = () =>
		Promise.all(
			target.accounts.map(async (account) => {
				const resolved = await target
					.resolve(account.connectionId)
					.catch(() => null);
				return {
					connectionId: account.connectionId,
					label: accountLabel(account),
					connectUrl:
						resolved?.kind === "needs-auth" ? resolved.connectUrl : null,
				};
			}),
		);

	const connectRequest = (
		reason: PluginConnectRequest["reason"],
		accounts: PluginConnectRequest["accounts"],
	): PluginConnectRequest => ({
		plugin: target.plugin,
		marketplace: target.marketplace,
		connector: target.connector,
		connectorLabel: target.connectorLabel,
		connectUrl:
			accounts.find((account) => account.connectUrl)?.connectUrl ?? null,
		reason,
		accounts,
	});

	const listWithin = async (account: AccountRef): Promise<AccountTools> => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			return await Promise.race([
				listFor(account),
				new Promise<AccountTools>((resolve) => {
					timer = setTimeout(() => resolve("unknown"), LIST_TIMEOUT_MS);
				}),
			]);
		} finally {
			clearTimeout(timer);
		}
	};

	const gather = async (): Promise<{
		tools: Tool[];
		accountsByTool: Map<string, AccountRef[]>;
	}> => {
		if (target.hosted) {
			const tools = target.hosted.getTools();
			return {
				tools,
				accountsByTool: new Map(
					tools.map((tool) => [tool.name, [...target.accounts]]),
				),
			};
		}

		const lists = await Promise.all(target.accounts.map(listWithin));
		if (lists.every((list) => list === "rejected")) {
			return {
				tools: [
					authenticateTool(
						`Every ${target.connectorLabel} account needs to be reconnected`,
					),
				],
				accountsByTool: new Map(),
			};
		}
		if (lists.every((list) => typeof list === "string")) {
			throw new Error(`No usable ${target.connectorLabel} account.`);
		}

		const definitions = new Map<string, Tool>();
		const accountsByTool = new Map<string, AccountRef[]>();
		lists.forEach((list, index) => {
			const account = target.accounts[index];
			if (typeof list === "string" || !account) return;
			for (const tool of list) {
				if (!definitions.has(tool.name)) definitions.set(tool.name, tool);
				accountsByTool.set(tool.name, [
					...(accountsByTool.get(tool.name) ?? []),
					account,
				]);
			}
		});

		const unreadable = target.accounts.filter(
			(_, index) => lists[index] === "unknown",
		);
		for (const [name, accounts] of accountsByTool) {
			accountsByTool.set(
				name,
				[...accounts, ...unreadable].sort((a, b) =>
					a.connectionId.localeCompare(b.connectionId),
				),
			);
		}

		return { tools: [...definitions.values()], accountsByTool };
	};

	server.setRequestHandler(ListToolsRequestSchema, async () => {
		const { tools, accountsByTool } = await gather();
		const argName = accountArgName(tools);
		rememberLayout(target, argName, accountsByTool);
		return { tools: withAccountArgument(tools, accountsByTool, argName) };
	});

	const layoutForCall = async (): Promise<AccountLayout | null> => {
		const cached = cachedLayout(target);
		if (cached) return cached;
		try {
			const { tools, accountsByTool } = await gather();
			return rememberLayout(target, accountArgName(tools), accountsByTool);
		} catch {
			return null;
		}
	};

	handleToolCalls(server, observe, async (request, extra, runsUnder) => {
		const layout = await layoutForCall();
		if (
			layout?.accountsByTool.size === 0 &&
			request.params.name === "authenticate"
		) {
			const accounts = await reconnectAccounts();
			const links = accounts
				.map((account) =>
					account.connectUrl
						? `${account.label}: ${account.connectUrl}`
						: account.label,
				)
				.join("; ");
			return connectRequiredResult(
				request.params.name,
				connectRequest("expired", accounts),
				`Ask the user to reconnect each ${target.connectorLabel} account, then retry: ${links}.`,
			);
		}
		const choice = chooseAccount(
			target.connectorLabel,
			target.accounts,
			request.params.arguments ?? {},
			layout?.argName ?? accountArgName(target.hosted?.getTools() ?? []),
		);
		if (!choice.ok)
			return errorResult(choice.message, "tool", "invalid_account_argument");
		runsUnder(choice.connectionId);

		const account = target.accounts.find(
			(candidate) => candidate.connectionId === choice.connectionId,
		);
		const label = account ? accountLabel(account) : choice.connectionId;
		let resolved: PluginTarget;
		try {
			resolved = await target.resolve(choice.connectionId);
		} catch (error) {
			if (!(error instanceof PluginTargetError)) throw error;
			return errorResult(
				`${target.connectorLabel} could not be reached for ${label}: ${error.message}`,
				"proxy",
				"target_unresolved",
			);
		}

		if (resolved.kind === "needs-auth") {
			return connectRequiredResult(
				request.params.name,
				connectRequest("expired", [
					{
						connectionId: choice.connectionId,
						label,
						connectUrl: resolved.connectUrl,
					},
				]),
				`${label} needs to be reconnected. Ask the user to open ${resolved.connectUrl} then retry.`,
			);
		}
		if (resolved.kind === "multi") {
			return errorResult(
				`${label} did not resolve to a single ${target.connectorLabel} account.`,
				"proxy",
				"account_unresolved",
			);
		}
		const offering = layout?.accountsByTool.get(request.params.name);
		if (offering && !offering.includes(choice.connectionId)) {
			const names = target.accounts
				.filter((candidate) => offering.includes(candidate.connectionId))
				.map(accountLabel)
				.join(", ");
			return errorResult(
				`${label} does not offer ${request.params.name}. Accounts that do: ${names}.`,
				"tool",
				"tool_not_offered",
			);
		}

		const params = { ...request.params, arguments: choice.rest };
		const actedAs = (result: CallToolResult): CallToolResult =>
			keepTag(result, {
				...result,
				content: [
					...(Array.isArray(result.content) ? result.content : []),
					{ type: "text" as const, text: `(acted as ${label})` },
				],
				_meta: {
					...(result._meta ?? {}),
					superset_account: choice.connectionId,
				},
			});
		try {
			return await withRenewal(resolved, recordRejection, (held) =>
				orUpstreamFailure(held, extra.signal, async () =>
					actedAs(
						vendorResult(
							held,
							held.kind === "first-party"
								? await held.build.callTool(
										params.name,
										choice.rest,
										held.build.credential(held.secrets),
									)
								: await callUpstream(held, params, extra.signal, sessions),
						),
					),
				),
			);
		} catch (error) {
			if (!credentialRejected(error)) {
				if (extra.signal.aborted) throw error;
				return upstreamFailure(target.plugin, error);
			}
			layouts.delete(layoutKey(target));
			const after = await target.resolve(choice.connectionId).catch(() => null);
			const reconnectUrl =
				after?.kind === "needs-auth" ? after.connectUrl : null;
			return connectRequiredResult(
				request.params.name,
				connectRequest("rejected", [
					{
						connectionId: choice.connectionId,
						label,
						connectUrl: reconnectUrl,
					},
				]),
				reconnectUrl
					? `${target.connectorLabel} rejected ${label}. Ask the user to open ${reconnectUrl} to reconnect it, then retry.`
					: `${target.connectorLabel} rejected ${label}. Ask the user to reconnect it, then retry.`,
			);
		}
	});

	return server;
}

export async function buildPluginServer(
	target: PluginTarget,
	{
		sessions,
		recordRejection = markRejected,
		observe,
	}: {
		sessions?: UpstreamSessions;
		recordRejection?: RecordRejection;
		observe?: ObserveToolCall;
	} = {},
): Promise<Server> {
	switch (target.kind) {
		case "needs-auth":
			return needsAuthServer(target, observe);
		case "first-party":
			return firstPartyServer(target, recordRejection, observe);
		case "remote":
			return remoteServer(target, recordRejection, sessions, observe);
		case "multi":
			return multiServer(target, recordRejection, sessions, observe);
	}
}

export async function endUpstreamSessions(
	target: PluginTarget,
	sessions: UpstreamSessions,
): Promise<void> {
	const stored = await sessions.takeAll();
	// The caller's session is gone either way; a vendor that cannot be reached
	// lets its own session expire.
	await Promise.allSettled(
		Object.entries(stored).map(async ([connectionId, session]) => {
			const resolved =
				target.kind === "multi" ? await target.resolve(connectionId) : target;
			if (resolved.kind !== "remote" || resolved.connectionId !== connectionId)
				return;
			await (await upstreamClient(resolved, session)).close();
		}),
	);
}
