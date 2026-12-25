import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { acpStartModes } from "@superset/chat/core";
import type { QueryClient } from "@tanstack/react-query";
import { isMissingProcedureError } from "@/lib/host-service/errors";
import { modeMenuOption } from "../modeMenuOptions";

const STALE_MS = 60_000;
const CAPABILITY_TIMEOUT_MS = 3_000;

/**
 * Minimum host version that shipped each chat harness prior to `sessions.capabilities`.
 * Harnesses absent from this map (such as `agy` and `fx`) arrived alongside or after
 * `sessions.capabilities`, so a host lacking the procedure cannot run them.
 */
const MIN_HOST_VERSION_FOR_PRESET: Readonly<Record<string, string>> = {
	claude: "1.34.0",
	codex: "1.34.0",
	opencode: "1.34.0",
	pi: "1.34.0",
	pdev: "1.39.0",
};

function parseVersion(value: string): number[] | null {
	const parts = value.trim().split("-")[0]?.split(".") ?? [];
	if (parts.length < 3) return null;
	const numbers = parts.slice(0, 3).map(Number);
	return numbers.some(Number.isNaN) ? null : numbers;
}

function versionAtLeast(version: string, floor: string): boolean | null {
	const actual = parseVersion(version);
	const min = parseVersion(floor);
	if (!actual || !min) return null;
	for (let index = 0; index < 3; index++) {
		const a = actual[index] ?? 0;
		const b = min[index] ?? 0;
		if (a !== b) return a > b;
	}
	return true;
}

function preCapabilitiesHostSupports(
	presetId: string,
	hostVersion: string | null | undefined,
): boolean {
	const minVersion = MIN_HOST_VERSION_FOR_PRESET[presetId];
	if (!minVersion) return false;
	if (!hostVersion) return true;
	return versionAtLeast(hostVersion, minVersion) ?? true;
}

export type AskHostChatSupport = (
	agent: string,
) => Promise<{ supported: boolean }>;

type CapabilitiesClient = {
	sessions: {
		capabilities: {
			query(input: { agent: string }): Promise<{ supported: boolean }>;
		};
	};
};

/**
 * A host that does not answer in time keeps the chat, which waits for it to come
 * back. A host too old to have `sessions.capabilities` only supports harnesses
 * that predated the endpoint.
 */
export async function hostChatsWith(
	agent: string,
	askHost: AskHostChatSupport,
	options?: {
		presetId?: string;
		hostVersion?: string | null;
		timeoutMs?: number;
	},
): Promise<boolean> {
	const presetId = options?.presetId ?? agent;
	const timeoutMs = options?.timeoutMs ?? CAPABILITY_TIMEOUT_MS;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<boolean>((resolve) => {
		timer = setTimeout(() => resolve(true), timeoutMs);
	});
	try {
		return await Promise.race([
			askHost(agent)
				.then(({ supported }) => supported)
				.catch((error: unknown) =>
					isMissingProcedureError(error)
						? preCapabilitiesHostSupports(presetId, options?.hostVersion)
						: true,
				),
			timeout,
		]);
	} finally {
		if (timer !== undefined) clearTimeout(timer);
	}
}

/** Remembered start mode for a preset when it is still one of the preset's chat modes. */
export function rememberedStartMode(
	presetId: string | null | undefined,
	modeByAgent: Record<string, string>,
): string | undefined {
	if (!presetId) return undefined;
	const saved = modeByAgent[presetId];
	if (!saved) return undefined;
	return acpStartModes(presetId)?.modes.some(({ id }) => id === saved)
		? saved
		: undefined;
}

/**
 * Terminal presets have no permission modes and skip approvals, so only an unset
 * or full-access mode can fall back to a terminal without widening permissions.
 */
export function canFallbackToTerminal(
	presetId: string,
	modeId: string | null | undefined,
): boolean {
	if (!modeId) return true;
	return Boolean(
		acpStartModes(presetId)?.modes.find(({ id }) => id === modeId)?.fullAccess,
	);
}

export function terminalFallbackUnavailableMessage({
	agentLabel,
	presetId,
	modeId,
	translate,
}: {
	agentLabel: string;
	presetId: string;
	modeId: string | null | undefined;
	translate: (message: MessageDescriptor) => string;
}): string {
	const startMode = modeId
		? acpStartModes(presetId)?.modes.find(({ id }) => id === modeId)
		: undefined;
	const modeLabel = startMode
		? modeMenuOption(startMode, translate).label
		: (modeId ?? "");
	return translate(
		msg({
			message: `${agentLabel} (${modeLabel}) needs a newer host to run as a chat. Update the host or choose Full access.`,
		}),
	);
}

export function hostChatSupportQueryKey(hostUrl: string, agent: string) {
	return ["host-chat-support", hostUrl, agent] as const;
}

export function askHostChatSupport(
	queryClient: QueryClient,
	hostUrl: string,
	client: CapabilitiesClient,
): AskHostChatSupport {
	return (agent) =>
		queryClient.fetchQuery({
			queryKey: hostChatSupportQueryKey(hostUrl, agent),
			queryFn: () => client.sessions.capabilities.query({ agent }),
			staleTime: STALE_MS,
		});
}
