import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	getAgentSetupTemplatesDir,
	mcpHeadersHelperCommand,
	readEnabledPlugins,
	reconcileMcpServers,
	setAgentSetupTemplatesDir,
	setupAgentIntegrations,
} from "@superset/agent-setup";
import { desiredPluginMcpServers } from "@superset/shared/plugins";
import { createApiClient } from "../api/createApiClient";
import { env } from "../env";
import { SandboxApiAuthProvider } from "../providers/auth";
import { setAgentIntegrationsReady } from "./agent-integrations-ready";
import { caught } from "./box-log-filter";
import { seedSandboxPlugins } from "./sandbox-plugins";

/** Agent launches wait for the first pass; an API that never answers must not hold them longer. */
const FIRST_PASS_DEADLINE_MS = 10_000;

function organizationBundleFetcher(signal?: AbortSignal) {
	if (env.SUPERSET_HOST_RUN_MODE !== "sandbox") return undefined;
	const api = createApiClient(
		env.SUPERSET_API_URL,
		new SandboxApiAuthProvider(),
		env.ORGANIZATION_ID,
	);
	return (name: string) =>
		api.plugins.organization.bundle.query({ name }, { signal });
}

/**
 * Locates the agent-setup template assets for this deployment. The CLI
 * tarball copies them to lib/agent-templates next to the host-service bundle
 * (see packages/cli/scripts/build-dist.ts); an env override exists for
 * custom launchers, mirroring SUPERSET_PTY_DAEMON_SCRIPT_PATH. When running
 * from TS source neither exists and @superset/agent-setup falls back to its
 * in-repo templates.
 */
function resolveAgentTemplatesDir(): string | undefined {
	const fromEnv = process.env.SUPERSET_AGENT_TEMPLATES_DIR?.trim();
	if (fromEnv) return fromEnv;
	const sideBySide = path.join(
		path.dirname(fileURLToPath(import.meta.url)),
		"agent-templates",
	);
	return existsSync(sideBySide) ? sideBySide : undefined;
}

/**
 * Provisions agent lifecycle hooks (~/.paradev/hooks/notify.sh + managed
 * entries in each agent's global config), PATH wrappers, and the zsh/bash
 * bootstrap files host-service's shell-launch path expects. The Electron app
 * does this at boot for hosts it spawns; a standalone (CLI-launched) host has
 * no other writer, which left headless hosts with no agent status at all
 * (#6254). Headless hosts have no per-agent disable setting, so every
 * supported agent is provisioned.
 */
async function provisionAgentIntegrations({
	preferCache,
	signal,
}: {
	preferCache: boolean;
	signal?: AbortSignal;
}): Promise<{ incomplete: boolean }> {
	try {
		const templatesDir = resolveAgentTemplatesDir();
		if (templatesDir) setAgentSetupTemplatesDir(templatesDir);
		// The ledger has to be on disk, and resolved against the templates dir
		// just applied, before setupAgentIntegrations reads it.
		const seeded = await seedSandboxPlugins(
			process.env,
			organizationBundleFetcher(signal),
			{ preferCache },
		);
		// Individual writers soft-fail on missing templates (each is
		// try/caught), which is exactly the silence that hid #6254 — surface a
		// broken install loudly instead of one warn per agent.
		const effectiveDir = getAgentSetupTemplatesDir();
		if (!existsSync(path.join(effectiveDir, "notify-hook.template.sh"))) {
			console.error(
				"[host-service] agent-setup templates missing; agent hooks will NOT work on this host. Reinstall the CLI or set SUPERSET_AGENT_TEMPLATES_DIR (dir):",
				effectiveDir,
			);
		}
		setupAgentIntegrations();

		// Plugin MCP entries converge here as well as at install time. An
		// install writes config only from the desktop process, so one made on
		// the web, from the CLI, or on a cloud box never reaches an agent
		// config; and a write can be declined when a same-named server is
		// configured elsewhere. This reads two files and does nothing when they
		// already agree, which is the usual case.
		// An unreadable ledger is not an empty one, and reconciling reaps
		// whatever is absent from the desired set: a torn write would take the
		// agent's managed servers with it.
		const enabled =
			process.env.NODE_ENV === "development" ||
			process.env.SUPERSET_ENV === "development"
				? null
				: readEnabledPlugins();
		const reports = enabled
			? reconcileMcpServers(
					desiredPluginMcpServers(enabled, {
						headersHelper: mcpHeadersHelperCommand(),
					}),
				)
			: [];
		for (const report of reports) {
			if (report.wrote) {
				console.log(
					"[host-service] MCP config updated (agent, servers):",
					report.agent,
					report.stale.join(", "),
				);
			}
		}
		return seeded;
	} catch (error) {
		console.warn(
			"[host-service] agent integration provisioning failed (continuing):",
			caught(error),
		);
		return { incomplete: false };
	}
}

/**
 * Starts provisioning without holding up listen(). Agent launches await the
 * first pass (`waitForAgentIntegrations()`), which uses an organization
 * plugin tree already on the drive and stops downloading at the deadline.
 * A plugin that got no fresh download is fetched again after it, unbounded.
 */
export function startAgentIntegrationsProvisioning(after: Promise<void>): void {
	const ready = after.then(() =>
		provisionAgentIntegrations({
			preferCache: true,
			signal: AbortSignal.timeout(FIRST_PASS_DEADLINE_MS),
		}),
	);
	setAgentIntegrationsReady(ready);
	void ready.then(({ incomplete }) =>
		incomplete ? provisionAgentIntegrations({ preferCache: false }) : undefined,
	);
}
