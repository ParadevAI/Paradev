import { parseAgentVersion } from "@superset/agent-setup/agent-binary";
import {
	MANAGED_CODING_AGENTS,
	type ManagedCodingAgent,
	managedAgentBinaryPath,
	managedCodexRootDir,
} from "@superset/agent-setup/managed-agent-binaries";
import { net } from "electron";
import { z } from "zod";
import { publicProcedure, router } from "../..";
import { isSignedByTeam, TEAM_IDS } from "../utils/code-signature";
import { macArch } from "../utils/mac-arch";
import { getProcessEnvWithShellEnv } from "../utils/shell-env";
import {
	createSingleInstall,
	INSTALL_STALL_MS,
	installSubscription,
} from "../utils/single-install";
import type { AgentInstallEvent } from "./utils/agent-install-event";
import {
	type CodingAgentStatus,
	detectCodingAgent,
} from "./utils/detect-coding-agent";
import { installClaudeCode } from "./utils/install-claude-code";
import { installCodex, removeStaleStaging } from "./utils/install-codex";
import { installGrok, removeStaleGrokStaging } from "./utils/install-grok";
import { runProcess } from "./utils/run-process";

const agentInput = z.object({ agent: z.enum(MANAGED_CODING_AGENTS) });

async function readVersion(binaryPath: string): Promise<string | null> {
	const result = await runProcess(binaryPath, ["--version"], {
		env: await getProcessEnvWithShellEnv(),
		timeoutMs: 30_000,
	}).catch(() => null);
	return result?.code === 0 ? parseAgentVersion(result.stdout) : null;
}

async function detect(input: {
	agent: ManagedCodingAgent;
	checkSignIn?: boolean;
}): Promise<CodingAgentStatus> {
	const env = await getProcessEnvWithShellEnv();
	return detectCodingAgent(
		input.agent,
		{
			userPath: async () => env.PATH ?? "",
			run: (command, args) =>
				runProcess(command, args, { env, timeoutMs: 15_000 }),
		},
		input,
	);
}

async function install(
	agent: ManagedCodingAgent,
	emit: (event: AgentInstallEvent) => void,
	signal: AbortSignal,
): Promise<AgentInstallEvent> {
	if (process.platform !== "darwin") {
		return { stage: "failed", reason: "unsupported" };
	}
	const fetch = (url: string, init?: RequestInit) => net.fetch(url, init);
	const arch = await macArch();
	if (agent === "grok") {
		return installGrok({
			fetch,
			arch,
			installedPath: managedAgentBinaryPath(agent),
			verifySignature: (binaryPath) => isSignedByTeam(binaryPath, TEAM_IDS.xai),
			readVersion,
			onProgress: emit,
			signal,
		});
	}
	if (agent === "claude") {
		return installClaudeCode({
			fetch,
			arch,
			installedPath: managedAgentBinaryPath("claude"),
			verifySignature: (binaryPath) =>
				isSignedByTeam(binaryPath, TEAM_IDS.anthropic),
			runInstall: async (binaryPath, args) => {
				const result = await runProcess(binaryPath, args, {
					env: await getProcessEnvWithShellEnv(),
					timeoutMs: 5 * 60_000,
					signal,
				});
				if (result.code !== 0) throw new Error("claude install failed");
			},
			readVersion,
			onProgress: emit,
			signal,
		});
	}
	return installCodex({
		fetch,
		arch,
		rootDir: managedCodexRootDir(),
		launcherPath: managedAgentBinaryPath("codex"),
		verifySignature: (binaryPath) =>
			isSignedByTeam(binaryPath, TEAM_IDS.openai),
		extractTarball: async (tarballPath, destDir) => {
			const result = await runProcess(
				"/usr/bin/tar",
				["-xzf", tarballPath, "--strip-components=1", "-C", destDir],
				{ env: { PATH: "/usr/bin:/bin" }, timeoutMs: 5 * 60_000, signal },
			);
			if (result.code !== 0) throw new Error("tar failed");
		},
		readVersion,
		onProgress: emit,
		signal,
	});
}

type AgentInstallUpdate = AgentInstallEvent | { stage: "cancelled" };

const agentInstalls = createSingleInstall<AgentInstallUpdate>({
	cancelled: { stage: "cancelled" },
	failed: { stage: "failed", reason: "install" },
	stall: {
		event: { stage: "failed", reason: "stalled" },
		afterMs: INSTALL_STALL_MS,
	},
});

export const createCodingAgentsRouter = () => {
	// No install runs yet at startup, so a download a quit app left is stale.
	void removeStaleStaging(managedCodexRootDir());
	const grokCleanup = removeStaleGrokStaging(managedAgentBinaryPath("grok"));

	return router({
		status: publicProcedure
			.input(agentInput.extend({ checkSignIn: z.boolean().optional() }))
			.query(({ input }) => detect(input)),
		install: publicProcedure.input(agentInput).subscription(({ input }) =>
			installSubscription<AgentInstallUpdate>((listener) =>
				agentInstalls.join(
					input.agent,
					async (emit, signal) => {
						if (input.agent === "grok") await grokCleanup;
						return install(input.agent, emit, signal);
					},
					listener,
				),
			),
		),
		installProgress: publicProcedure
			.input(agentInput)
			.subscription(({ input }) =>
				installSubscription<AgentInstallUpdate>(
					(listener) => agentInstalls.watch(input.agent, listener),
					{ endAtLast: false },
				),
			),
		cancelInstall: publicProcedure.input(agentInput).mutation(({ input }) => {
			agentInstalls.cancel(input.agent);
		}),
	});
};
