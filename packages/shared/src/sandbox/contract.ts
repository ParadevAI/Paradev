/**
 * The contract between the control plane, host-service and the box.
 *
 * Three readers share one vocabulary: the API writes `sandbox.conf` at claim
 * and wake and pushes the managed env; host-service reads its env and the
 * push; `superset-boot` is shell, runs before any Node process, and sources
 * `contract.sh`, which `build.ts` renders from the constants here. A change
 * to a path, port or key is one edit in this file and the bundle hash moves.
 */
import { z } from "zod";

/** Bumped when a box booted on the previous contract can no longer be driven. */
export const SANDBOX_CONTRACT_VERSION = 1;

export const SANDBOX_USER = "ubuntu";

/** Absolute paths on the box. `rootfs/` in the bundle mirrors these. */
export const SANDBOX_PATHS = {
	workspace: "/workspace",
	home: "/home/ubuntu",
	/** `<bundleRoot>/<sha256>/` per bundle, `current` symlink, `current.bundle-hash`. */
	bundleRoot: "/opt/superset/bundle",
	/** `<hostRoot>/<sha256>/` per runtime, `current` symlink, `current.version`. */
	hostRoot: "/opt/superset/host",
	conf: "/etc/superset/sandbox.conf",
	/** The environment's `config.toml`, rewritten on every create and wake; empty when it has none. */
	environmentConfig: "/etc/superset/environment.toml",
	contract: "/etc/superset/contract.sh",
	state: "/var/lib/superset",
	docker: "/var/lib/docker",
	hostDb: "/var/lib/superset/host.db",
	/** The default terminal's id, so a wake runs it in the tab that already shows it. */
	runTerminal: "/var/lib/superset/start-hook-run-terminal",
	/** One marker per repository path once its checkout is in place. */
	checkouts: "/var/lib/superset/checkouts",
	logs: "/var/log/superset",
	bootLog: "/var/log/superset/boot.log",
	run: "/run/superset",
	steps: "/usr/local/share/superset/steps",
	media: "/usr/local/share/superset/media",
	desktopTemplates: "/usr/local/share/superset/desktop",
	/** Files a home starts with, at their path under it; copied only where the home has none. */
	homeSeed: "/usr/local/share/superset/home-seed",
	/** Desktop defaults, an XDG config dir above /etc/xdg; a person's own ~/.config overrides them. */
	xdgDefaults: "/usr/local/share/superset/xdg",
	/** Preloaded into host-service; turns on the V8 compile cache the image build fills beside it. */
	compileCacheImport: "/usr/local/share/superset/compile-cache.mjs",
	compileCache: "/usr/local/share/superset/compile-cache",
	backgrounds: "/usr/share/backgrounds/superset",
	/** A read-only snapshot of the region's agent-tools drive, when one is mounted. */
	agents: "/opt/agents",
	/** The workspace's own read-write drive, when it has one. */
	workspaceDrive: "/mnt/superset-drive",
	/** One line on the workspace drive: the id of the workspace it belongs to. */
	workspaceDriveOwner: "/mnt/superset-drive/owner",
	/**
	 * A drive with `driveWorkspace` is in the drive layout: the boot binds
	 * these four onto `workspace`, `home`, `state` and `docker`.
	 */
	driveWorkspace: "/mnt/superset-drive/workspace",
	driveHome: "/mnt/superset-drive/home",
	driveState: "/mnt/superset-drive/state",
	driveDocker: "/mnt/superset-drive/docker",
	/** On an overlay root, the directories of the box's own disk shared read-only into the overlay. */
	overlayShared: ["/etc/superset", "/etc/codex"],
	overlayRootCommand: "/usr/local/bin/superset-overlay-root",
	/** Run as root right before every stop we send: `freeze`, or `thaw` when the stop failed. */
	quiesceCommand: "/usr/local/bin/superset-quiesce",
} as const;

/**
 * The agent CLIs of one bundle in one region: written once by the release,
 * then only ever mounted read-only. A drive only mounts in its own region.
 */
export function sandboxAgentToolsDrive(
	region: string,
	bundleSha: string,
): string {
	return `agent-tools-${region}-${bundleSha.slice(0, 12)}`;
}

export const SANDBOX_AGENT_TOOLS_DRIVE_PATTERN =
	/^agent-tools-[a-z]+[0-9]+-[0-9a-f]{12}$/;

/** A workspace's own read-write drive, named after its box. */
export function sandboxWorkspaceDrive(providerSandboxId: string): string {
	return `drive-${providerSandboxId}`;
}

export const SANDBOX_WORKSPACE_DRIVE_PATTERN = /^drive-ws-[0-9a-z]+$/;

export function sandboxTemplateDrive(
	environmentId: string,
	buildId: string,
	region: string,
): string {
	return `tpl-${environmentId.slice(0, 8)}-${buildId.slice(0, 8)}-${region}`;
}

export const SANDBOX_TEMPLATE_DRIVE_PATTERN =
	/^tpl-[0-9a-f]{8}-[0-9a-f]{8}-[a-z]+[0-9]+$/;

/** A box with its own drive, or on a template-drive environment, runs the newest bundle, not the environment's. */
export function runsNewestBundle(
	workspaceDrive: string | null,
	sourceRef: string,
): boolean {
	return !!workspaceDrive || SANDBOX_TEMPLATE_DRIVE_PATTERN.test(sourceRef);
}

/** Every port a workspace publishes, and the loopback ones behind them. */
export const SANDBOX_PORTS = {
	hostService: 4879,
	/** websockify, bridging the desktop's VNC server to the pane. */
	desktop: 6080,
	vnc: 5900,
	chromeDebug: 9222,
} as const;

/** Ports the platform publishes for every workspace; a repo's `ports` add to these. */
export const SANDBOX_PUBLISHED_PORTS: readonly number[] = [
	SANDBOX_PORTS.hostService,
];

export const SANDBOX_DISPLAY = {
	number: ":1",
	width: 1920,
	height: 1200,
	depth: 24,
	dpi: 96,
	uiFont: "Inter 10",
	titleFont: "Inter Bold 10",
	monospaceFont: "JetBrainsMono Nerd Font 10",
	terminalFont: "JetBrainsMono Nerd Font 11",
	dockIconSize: 48,
	cursorSize: 24,
	panelHeight: 28,
} as const;

/** Tag and log attribute names that readers use to find a workspace's records in Sentry. */
export const SANDBOX_TELEMETRY_KEYS = {
	cloudWorkspaceId: "cloud_workspace.id",
	organizationId: "organization.id",
	bootId: "boot.id",
	environmentId: "environment.id",
	buildId: "environment_build.id",
} as const;

/**
 * The Vercel tag keys on every sandbox the control plane and the release make:
 * what the box is and whose. Vercel allows 5 tags per sandbox.
 */
export const SANDBOX_TAG_KEYS = {
	kind: "kind",
	organizationId: "org",
	workspaceId: "workspace",
	environmentId: "environment",
	buildId: "build",
	userId: "user",
	/** On a saved box whose workspace moved to a drive: when, in ms since the epoch. */
	movedAt: "moved",
} as const;

/** The values of the `kind` tag. */
export const SANDBOX_KINDS = {
	workspace: "workspace",
	/** A box that belongs to an environment: a build's box, a build's template box, or a golden. */
	environment: "environment",
	/** Release goldens, probes and checks: platform cost, never a customer's. */
	internal: "internal",
} as const;

export type SandboxKind = (typeof SANDBOX_KINDS)[keyof typeof SANDBOX_KINDS];

type SandboxTagValues = { kind: SandboxKind } & Partial<
	Record<Exclude<keyof typeof SANDBOX_TAG_KEYS, "kind">, string | null>
>;

/** The Vercel tags of one box; empty values are left out. */
export function sandboxTags(values: SandboxTagValues): Record<string, string> {
	const tags: Record<string, string> = {};
	for (const [field, value] of Object.entries(values)) {
		if (value) tags[SANDBOX_TAG_KEYS[field as keyof SandboxTagValues]] = value;
	}
	return tags;
}

export const PRODUCTION_SANDBOX_PROJECT_ID = "prj_mvHIiIZ1QUEpBK2cxmL1PCzOYPfb";

/** Where `sync-assets` fetches by hash: `<base>/<sha256><suffix>`. */
export const SANDBOX_ASSET_BASE_URL = "https://cdn.superset.sh/sandbox";

/**
 * Bundles released before Sazabi moved to OTLP exit at boot without this key
 * when they have a Sentry DSN. The host is `.invalid`, so they send nothing.
 */
export const LEGACY_SAZABI_SENTRY_DSN =
	"https://sazabi@intake.sazabi.invalid/0";

/**
 * What the control plane writes into `sandbox.conf` when a workspace claims
 * a box, and rewrites on every wake. Identity and non-secret configuration
 * only; readable by everyone on the box. The host secret never lands here:
 * it rides in the env of the `runCommand` that starts boot.
 */
export const sandboxIdentitySchema = z.object({
	SUPERSET_SANDBOX_CONTRACT: z.literal(String(SANDBOX_CONTRACT_VERSION)),
	/** The bundle the environment pins; the box installs it before anything else runs. */
	SUPERSET_BUNDLE_SHA: z.string().regex(/^[0-9a-f]{64}$/),
	SUPERSET_API_URL: z.string().url(),
	SUPERSET_SANDBOX_WORKSPACE_ID: z.string().uuid(),
	SUPERSET_SANDBOX_ORGANIZATION_ID: z.string().uuid(),
	/** Absent for a workspace nobody created, such as an automation's. */
	SUPERSET_SANDBOX_CREATOR_USER_ID: z.string().uuid().optional(),
	/**
	 * The repositories this workspace checks out, as JSON
	 * (`sandboxRepositoriesSchema`): each at `<workspace>/<path>` on its
	 * branch. The first is the primary: the one the workspace opens on and
	 * whose Paradev config the box runs.
	 */
	SUPERSET_SANDBOX_REPOSITORIES: z.string().min(2),
	SUPERSET_SANDBOX_PLUGINS: z.string().min(2).optional(),
	/** The environment row's source (image name or golden), for telemetry. */
	SUPERSET_SANDBOX_IMAGE_TAG: z.string().min(1),
	SUPERSET_SANDBOX_PROVIDER: z.string().min(1),
	HOST_SERVICE_SENTRY_DSN: z.string().optional(),
	HOST_SERVICE_SAZABI_SENTRY_DSN: z.literal(LEGACY_SAZABI_SENTRY_DSN),
	HOST_SERVICE_SAZABI_OTLP_URL: z.string().url(),
	HOST_SERVICE_SENTRY_ENVIRONMENT: z.string().optional(),
	/** The root is an overlay whose upper is on the workspace drive. Absent is off. */
	SUPERSET_SANDBOX_OVERLAY: z.literal("1").optional(),
	/** A built-in agent to run once on first boot; see cloud-agent-launch. */
	SUPERSET_SANDBOX_AGENT: z.string().optional(),
	SUPERSET_SANDBOX_AGENT_PROMPT: z.string().optional(),
	SUPERSET_SANDBOX_AGENT_MODEL: z.string().optional(),
	SUPERSET_SANDBOX_AGENT_EFFORT: z.string().optional(),
	SUPERSET_SANDBOX_AGENT_MODE: z.string().optional(),
	/** Comma-separated cloud upload ids the box pulls before launching. */
	SUPERSET_SANDBOX_AGENT_ATTACHMENTS: z.string().optional(),
	SUPERSET_SANDBOX_AGENT_SURFACE: z.enum(["terminal", "chat"]).optional(),
	/** Automation run that created this box; absent for a manual launch. */
	SUPERSET_SANDBOX_AGENT_AUTOMATION_RUN_ID: z.string().uuid().optional(),
	/** The terminal id the creator promised; the agent launches under it. */
	SUPERSET_SANDBOX_AGENT_TERMINAL_ID: z.string().uuid().optional(),
	/** The chat session id the creator asked for; the chat takes it when it is free. */
	SUPERSET_SANDBOX_AGENT_SESSION_ID: z.string().uuid().optional(),
});

export type SandboxIdentity = z.infer<typeof sandboxIdentitySchema>;

/** The `path` of a repository that is the workspace root itself. */
export const SANDBOX_ROOT_CHECKOUT = ".";

/**
 * One checkout on the box; `path` is relative to the workspace root, or
 * `SANDBOX_ROOT_CHECKOUT` for the root itself.
 */
export const sandboxRepositorySchema = z.object({
	url: z.string().url(),
	/** The branch the checkout ends up on: work happens here, never on the base. */
	branch: z.string().min(1),
	/**
	 * The remote branch `branch` is cut from. Absent means `branch` is itself
	 * the base, and the checkout tracks it instead of branching off it.
	 */
	baseBranch: z.string().min(1).optional(),
	path: z.string().regex(/^(\.|[A-Za-z0-9_-][A-Za-z0-9._-]*)$/),
});
export const sandboxRepositoriesSchema = z
	.array(sandboxRepositorySchema)
	.min(1);
export type SandboxRepository = z.infer<typeof sandboxRepositorySchema>;

export const sandboxPluginSchema = z.object({
	marketplace: z.string().min(1),
	name: z.string().min(1),
	version: z.string().min(1),
	enabled: z.boolean(),
});
export const sandboxPluginsSchema = z.array(sandboxPluginSchema);
export type SandboxPlugin = z.infer<typeof sandboxPluginSchema>;

/**
 * Where a repository lands. A lone repository is the workspace root itself;
 * several sit under it by name, the owner disambiguating a clash.
 */
export function sandboxRepositoryPath(
	repo: { owner: string; name: string },
	all: ReadonlyArray<{ owner: string; name: string }>,
): string {
	if (all.length === 1) return SANDBOX_ROOT_CHECKOUT;
	const clash = all.some(
		(other) => other.name === repo.name && other.owner !== repo.owner,
	);
	return clash ? `${repo.owner}-${repo.name}` : repo.name;
}

/** The absolute directory of a checkout under the workspace root. */
export function sandboxCheckoutDir(root: string, path: string): string {
	return path === SANDBOX_ROOT_CHECKOUT ? root : `${root}/${path}`;
}

/**
 * The managed environment the control plane pushes into host-service after
 * boot: the environment's variables and the credential placeholders, replaced
 * as a whole on every push. New terminals and agent launches inherit it;
 * nothing writes it to disk.
 */
export const sandboxManagedEnvSchema = z.object({
	variables: z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/), z.string()),
});

export type SandboxManagedEnv = z.infer<typeof sandboxManagedEnvSchema>;

/** `KEY='value'` lines a POSIX shell sources; a quote inside becomes `'\''`. */
export function renderShellAssignments(
	entries: Record<string, string | number | undefined>,
): string {
	return Object.entries(entries)
		.filter(
			(entry): entry is [string, string | number] => entry[1] !== undefined,
		)
		.map(([key, value]) => `${key}='${String(value).replaceAll("'", "'\\''")}'`)
		.join("\n")
		.concat("\n");
}

/** The `sandbox.conf` body for one workspace. */
export function renderSandboxConf(identity: SandboxIdentity): string {
	return renderShellAssignments(sandboxIdentitySchema.parse(identity));
}

/**
 * The shell-visible half of this module. Rendered into
 * `rootfs/etc/superset/contract.sh` at build so `superset-boot` and the steps
 * read the same names the API and host-service use.
 */
export function renderContractShell(): string {
	return renderShellAssignments({
		SUPERSET_CONTRACT_VERSION: SANDBOX_CONTRACT_VERSION,
		SUPERSET_USER: SANDBOX_USER,
		SUPERSET_WORKSPACE_DIR: SANDBOX_PATHS.workspace,
		SUPERSET_USER_HOME: SANDBOX_PATHS.home,
		SUPERSET_BUNDLE_ROOT: SANDBOX_PATHS.bundleRoot,
		SUPERSET_HOST_ROOT: SANDBOX_PATHS.hostRoot,
		SUPERSET_CONF: SANDBOX_PATHS.conf,
		SUPERSET_STATE_DIR: SANDBOX_PATHS.state,
		SUPERSET_HOST_DB: SANDBOX_PATHS.hostDb,
		SUPERSET_CHECKOUTS_DIR: SANDBOX_PATHS.checkouts,
		SUPERSET_LOG_DIR: SANDBOX_PATHS.logs,
		SUPERSET_BOOT_LOG: SANDBOX_PATHS.bootLog,
		SUPERSET_RUN_DIR: SANDBOX_PATHS.run,
		SUPERSET_STEPS_DIR: SANDBOX_PATHS.steps,
		SUPERSET_MEDIA_DIR: SANDBOX_PATHS.media,
		SUPERSET_DESKTOP_TEMPLATES: SANDBOX_PATHS.desktopTemplates,
		SUPERSET_HOME_SEED_DIR: SANDBOX_PATHS.homeSeed,
		SUPERSET_XDG_DEFAULTS_DIR: SANDBOX_PATHS.xdgDefaults,
		SUPERSET_COMPILE_CACHE_IMPORT: SANDBOX_PATHS.compileCacheImport,
		SUPERSET_BACKGROUNDS_DIR: SANDBOX_PATHS.backgrounds,
		SUPERSET_AGENTS_DIR: SANDBOX_PATHS.agents,
		SUPERSET_WORKSPACE_DRIVE_DIR: SANDBOX_PATHS.workspaceDrive,
		SUPERSET_WORKSPACE_DRIVE_OWNER: SANDBOX_PATHS.workspaceDriveOwner,
		SUPERSET_DRIVE_WORKSPACE_DIR: SANDBOX_PATHS.driveWorkspace,
		SUPERSET_DRIVE_HOME_DIR: SANDBOX_PATHS.driveHome,
		SUPERSET_DRIVE_STATE_DIR: SANDBOX_PATHS.driveState,
		SUPERSET_DRIVE_DOCKER_DIR: SANDBOX_PATHS.driveDocker,
		SUPERSET_DOCKER_DIR: SANDBOX_PATHS.docker,
		SUPERSET_OVERLAY_SHARED_DIRS: SANDBOX_PATHS.overlayShared.join(" "),
		SUPERSET_OVERLAY_ROOT_COMMAND: SANDBOX_PATHS.overlayRootCommand,
		SUPERSET_HOST_SERVICE_PORT: SANDBOX_PORTS.hostService,
		SUPERSET_DESKTOP_PORT: SANDBOX_PORTS.desktop,
		SUPERSET_VNC_PORT: SANDBOX_PORTS.vnc,
		SUPERSET_CHROME_DEBUG_PORT: SANDBOX_PORTS.chromeDebug,
		SUPERSET_DISPLAY: SANDBOX_DISPLAY.number,
		SUPERSET_DISPLAY_WIDTH: SANDBOX_DISPLAY.width,
		SUPERSET_DISPLAY_HEIGHT: SANDBOX_DISPLAY.height,
		SUPERSET_DISPLAY_DEPTH: SANDBOX_DISPLAY.depth,
		SUPERSET_DISPLAY_DPI: SANDBOX_DISPLAY.dpi,
		SUPERSET_ASSET_BASE_URL: SANDBOX_ASSET_BASE_URL,
	});
}
