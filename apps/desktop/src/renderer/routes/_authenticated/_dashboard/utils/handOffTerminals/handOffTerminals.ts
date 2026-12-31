import { MAX_ATTACHMENTS } from "@superset/shared/attachment-limits";
import type { HostServiceClient } from "renderer/lib/host-service-client";
import { releaseSourceTerminals } from "../releaseSourceTerminals";

/** A terminal agent `teleport.prepareWorkspace` stopped and uploaded. */
export type MovingTerminal = {
	terminalId: string;
	leaseId?: string;
	agent: string;
	agentId: string;
	harnessSessionId: string;
	title: string;
	bundle: { fileId: string; sha256: string; byteLength: number };
};

/** Titles of the terminals that did not move: started again at the source, or not. */
export type TerminalHandoff = { stayed: string[]; notRestarted: string[] };

type Host = Pick<HostServiceClient, "teleport">;

const RETRYABLE_CODES = new Set([
	"BAD_GATEWAY",
	"SERVICE_UNAVAILABLE",
	"GATEWAY_TIMEOUT",
	"TIMEOUT",
]);

function isRefusal(error: unknown) {
	const code = (error as { data?: { code?: string } } | null)?.data?.code;
	return (
		!!code &&
		[
			"PRECONDITION_FAILED",
			"BAD_REQUEST",
			"NOT_FOUND",
			"FORBIDDEN",
			"UNAUTHORIZED",
			"METHOD_NOT_SUPPORTED",
		].includes(code)
	);
}

/** A host that answered with a refusal will answer the same again; one that did not answer, or was not up, may not. */
function isRetryable(error: unknown): boolean {
	const code =
		typeof error === "object" && error !== null && "data" in error
			? (error as { data?: { code?: string } }).data?.code
			: undefined;
	return code === undefined || RETRYABLE_CODES.has(code);
}

/**
 * Starts each moved terminal's agent in the workspace it moved to. `connect`
 * is tried up to `attempts` times for a destination that is still starting;
 * an answer that retrying will not change ends the wait at once. Only a confirmed refusal can restart a terminal at the source.
 */
export async function handOffTerminals({
	terminals,
	source,
	sourceWorkspaceId,
	toWorkspaceId,
	connect,
	resolveUrls,
	attempts = 1,
	retryDelayMs = 0,
	sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: {
	terminals: readonly MovingTerminal[];
	source: Host;
	sourceWorkspaceId: string;
	toWorkspaceId: string;
	connect: () => Promise<Host>;
	resolveUrls: (
		fileIds: string[],
	) => Promise<readonly { fileId: string; url: string }[]>;
	attempts?: number;
	retryDelayMs?: number;
	sleep?: (ms: number) => Promise<void>;
}): Promise<TerminalHandoff> {
	if (terminals.length === 0) return { stayed: [], notRestarted: [] };
	let remaining = [...terminals];
	const refused: MovingTerminal[] = [];
	const uncertain: MovingTerminal[] = [];
	try {
		const urls = new Map<string, string>();
		for (let index = 0; index < terminals.length; index += MAX_ATTACHMENTS) {
			const fileIds = terminals
				.slice(index, index + MAX_ATTACHMENTS)
				.map((terminal) => terminal.bundle.fileId);
			for (const { fileId, url } of await resolveUrls(fileIds)) {
				urls.set(fileId, url);
			}
		}
		for (let attempt = 1; attempt <= attempts; attempt++) {
			const settled = new Set<MovingTerminal>();
			let lastError: unknown = null;
			try {
				const host = await connect();
				for (const terminal of remaining) {
					const url = urls.get(terminal.bundle.fileId);
					if (!url) {
						refused.push(terminal);
						settled.add(terminal);
						continue;
					}
					if (terminal.leaseId) {
						const claim = await source.teleport.claimTerminal
							.mutate({
								terminalId: terminal.terminalId,
								leaseId: terminal.leaseId,
							})
							.catch(() => null);
						if (!claim) {
							refused.push(terminal);
							settled.add(terminal);
							continue;
						}
						if (!claim.claimed) {
							uncertain.push(terminal);
							settled.add(terminal);
							continue;
						}
					}
					await host.teleport.importTerminalSession
						.mutate({
							workspaceId: toWorkspaceId,
							agent: terminal.agent,
							agentId: terminal.agentId,
							harnessSessionId: terminal.harnessSessionId,
							bundle: { ...terminal.bundle, url },
						})
						.then(
							() => settled.add(terminal),
							(error: unknown) => {
								lastError = error;
								if (isRefusal(error)) refused.push(terminal);
								else uncertain.push(terminal);
								settled.add(terminal);
							},
						);
				}
			} catch (error) {
				lastError = error;
				if (!isRetryable(error)) {
					refused.push(...remaining);
					remaining = [];
					break;
				}
			}
			remaining = remaining.filter((terminal) => !settled.has(terminal));
			if (remaining.length === 0) break;
			if (attempt === attempts) {
				console.warn(
					"[workspace-move] terminals did not reach the destination",
					lastError,
				);
				break;
			}
			await sleep(retryDelayMs);
		}
	} catch (error) {
		console.warn("[workspace-move] could not hand off the terminals", error);
		refused.push(...remaining);
		remaining = [];
	}
	const stayed = [...refused, ...remaining];
	const failedIds = new Set(
		await releaseSourceTerminals(
			source,
			sourceWorkspaceId,
			stayed.map((terminal) => terminal.terminalId),
		),
	);
	return {
		stayed: stayed
			.filter((terminal) => !failedIds.has(terminal.terminalId))
			.map((terminal) => terminal.title),
		notRestarted: [
			...uncertain,
			...stayed.filter((terminal) => failedIds.has(terminal.terminalId)),
		].map((terminal) => terminal.title),
	};
}

/** The terminals the source host left running, or could not start again, when it prepared the move. */
export function skippedTerminalNames(
	skipped: readonly { title: string; reason: string; stopped?: boolean }[] = [],
): TerminalHandoff {
	const named = skipped.filter((terminal) => terminal.reason !== "not_started");
	return {
		stayed: named
			.filter((terminal) => !terminal.stopped)
			.map((terminal) => terminal.title),
		notRestarted: named
			.filter((terminal) => terminal.stopped)
			.map((terminal) => terminal.title),
	};
}

export function mergeHandoffs(
	first: TerminalHandoff,
	second: TerminalHandoff,
): TerminalHandoff {
	return {
		stayed: [...first.stayed, ...second.stayed],
		notRestarted: [...first.notRestarted, ...second.notRestarted],
	};
}
