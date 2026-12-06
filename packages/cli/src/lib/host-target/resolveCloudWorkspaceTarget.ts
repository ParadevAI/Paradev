import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { CLIError } from "@superset/cli-framework";
import type { AppRouter as HostServiceRouter } from "@superset/host-service/trpc";
import { getHostId } from "@superset/shared/host-info";
import { SUPERSET_LAUNCH_SOURCE_HEADER } from "@superset/shared/host-routing";
import {
	createSandboxAccess,
	isGrantFresh,
	type SandboxGrant,
} from "@superset/shared/sandbox/access";
import { SANDBOX_GATE_READDRESSED_HEADER } from "@superset/shared/sandbox/gate";
import {
	callWithWake,
	SANDBOX_PROVISIONING_STATUS,
	SANDBOX_STOPPED_STATUS,
} from "@superset/shared/sandbox/reach";
import { createTRPCClient, httpBatchLink, TRPCClientError } from "@trpc/client";
import SuperJSON from "superjson";
import type { ApiClient } from "../api-client";
import { readJwtClaim } from "./readJwtClaim";
import {
	HOST_MAX_URL_LENGTH,
	type HostServiceClient,
	type ResolvedHostTarget,
} from "./resolveHostTarget";

type HostWorkspaceRows = Awaited<
	ReturnType<HostServiceClient["workspace"]["list"]["query"]>
>;

type Ticket = SandboxGrant;

const REACH_TIMEOUT_MS = 8_000;
/** A ticket without an address waits while the gate holds a box being made. */
const UNADDRESSED_REACH_TIMEOUT_MS = 75_000;

class StoppedError extends Error {
	constructor() {
		super("The gate answered 410: the cloud workspace is asleep");
	}
}

class StaleAddressError extends Error {
	constructor() {
		super(
			"The gate reached the cloud workspace at a newer address than the ticket's",
		);
	}
}

function ticketsPath(): string {
	return join(resolveAppHomeDir(), "cloud-workspace-tickets.json");
}

/**
 * host-service inside a cloud workspace's sandbox, reached through the gate
 * with a ticket: the one from the last call, then a fresh one, and only when
 * the gate answers 410 (asleep) one explicit wake.
 */
export async function resolveCloudWorkspaceTarget(options: {
	api: ApiClient;
	organizationId: string;
	workspaceId: string;
}): Promise<{ target: ResolvedHostTarget; workspaces: HostWorkspaceRows }> {
	const key = `${options.organizationId}:${options.workspaceId}`;
	const access = createSandboxAccess<Ticket>((id, wake) =>
		askApi(options, () =>
			wake
				? options.api.cloudWorkspace.access.mutate({ id, wake: true })
				: options.api.cloudWorkspace.tickets
						.mutate({ ids: [id] })
						.then(({ tickets }) => {
							const ticket = tickets.find((candidate) => candidate.id === id);
							if (ticket) return ticket;
							throw new CLIError(
								`Cloud workspace ${id} is not in this organization, or it is archived or failed`,
								"Check it with: paradev workspaces list",
							);
						}),
		),
	);
	const cached = readTickets()[key];
	if (cached && isGrantFresh(cached)) {
		try {
			return await reach(options.workspaceId, cached);
		} catch {
			writeTicket(key, null);
		}
	}
	return callWithWake({
		access,
		workspaceId: options.workspaceId,
		cached: null,
		call: async (ticket) => {
			const reached = await reach(options.workspaceId, ticket);
			if (readJwtClaim(ticket.token, "target")) writeTicket(key, ticket);
			return reached;
		},
		isUnanswered: (error) => error instanceof StoppedError,
	});
}

async function reach(
	workspaceId: string,
	ticket: Ticket,
): Promise<{
	target: ResolvedHostTarget;
	workspaces: HostWorkspaceRows;
}> {
	const target = targetFor(workspaceId, ticket);
	const timeoutMs = readJwtClaim(ticket.token, "target")
		? REACH_TIMEOUT_MS
		: UNADDRESSED_REACH_TIMEOUT_MS;
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const workspaces = await Promise.race([
			target.client.workspace.list.query(),
			new Promise<never>((_, reject) => {
				timer = setTimeout(
					() =>
						reject(
							new CLIError(
								`Cloud workspace ${workspaceId} did not answer within ${timeoutMs / 1000}s`,
							),
						),
					timeoutMs,
				);
			}),
		]);
		return { target, workspaces };
	} catch (error) {
		const cause = error instanceof TRPCClientError ? error.cause : error;
		throw cause instanceof StoppedError ||
			cause instanceof StaleAddressError ||
			cause instanceof CLIError
			? cause
			: error;
	} finally {
		clearTimeout(timer);
	}
}

async function gateFetch(...args: Parameters<typeof fetch>): Promise<Response> {
	const response = await fetch(...args);
	if (response.status === SANDBOX_STOPPED_STATUS) throw new StoppedError();
	if (response.headers.has(SANDBOX_GATE_READDRESSED_HEADER)) {
		throw new StaleAddressError();
	}
	if (response.status === SANDBOX_PROVISIONING_STATUS) {
		throw new CLIError(
			"The cloud workspace is still being set up",
			"Try again in a minute; check it with: paradev workspaces list",
		);
	}
	return response;
}

async function askApi(
	options: { workspaceId: string },
	request: () => Promise<{ url: string; token: string; expiresAt: Date }>,
): Promise<Ticket> {
	try {
		const access = await request();
		return {
			url: access.url,
			token: access.token,
			expiresAt: new Date(access.expiresAt).getTime(),
		};
	} catch (error) {
		if (!(error instanceof TRPCClientError)) throw error;
		const code = error.data?.code;
		if (code === "NOT_FOUND") {
			throw new CLIError(
				`No cloud workspace ${options.workspaceId} in this organization`,
				"Pass --local for a workspace on this machine, or --host <id> for another host",
			);
		}
		throw new CLIError(
			`Cloud workspace ${options.workspaceId}: ${error.message}`,
			code === "TIMEOUT"
				? "The sandbox is still starting; try again in a few seconds"
				: "Check it with: paradev workspaces list",
		);
	}
}

function targetFor(workspaceId: string, ticket: Ticket): ResolvedHostTarget {
	return {
		kind: "cloud",
		hostId: `cloud:${workspaceId}`,
		client: createTRPCClient<HostServiceRouter>({
			links: [
				httpBatchLink({
					url: `${ticket.url}/trpc`,
					maxURLLength: HOST_MAX_URL_LENGTH,
					transformer: SuperJSON,
					fetch: gateFetch as Parameters<typeof httpBatchLink>[0]["fetch"],
					headers: {
						Authorization: `Bearer ${ticket.token}`,
						"x-superset-client-machine-id": getHostId(),
						[SUPERSET_LAUNCH_SOURCE_HEADER]: "cli",
					},
				}),
			],
		}),
		ws: {
			baseWsUrl: ticket.url.replace(/^http/, "ws"),
			token: ticket.token,
		},
	};
}

function readTickets(): Record<string, Ticket> {
	const path = ticketsPath();
	if (!existsSync(path)) return {};
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return {};
	}
}

function writeTicket(key: string, ticket: Ticket | null): void {
	const now = Date.now();
	const kept = Object.fromEntries(
		Object.entries(readTickets()).filter(
			([entryKey, entry]) => entryKey !== key && entry.expiresAt > now,
		),
	);
	if (ticket) {
		kept[key] = {
			url: ticket.url,
			token: ticket.token,
			expiresAt: ticket.expiresAt,
		};
	}
	const path = ticketsPath();
	try {
		writeFileSync(path, JSON.stringify(kept), { mode: 0o600 });
		chmodSync(path, 0o600);
	} catch {
		// A ticket that cannot be cached is minted again next call.
	}
}
