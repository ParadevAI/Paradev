import { dirname, resolve } from "node:path";
import type { BunPlugin } from "bun";
import type { Audience } from "./command";
import type { HelpBranding } from "./help";
import type { GenericBuilderInternals } from "./option";

export interface CliConfig {
	name: string;
	version: string;
	/** Relative (to the config file) path to the commands directory. */
	commandsDir: string;
	/** Relative (to the config file) output path. Defaults to `./dist/<name>`. */
	outfile?: string;
	/** Build-time constants forwarded to `Bun.build({ define })`. */
	define?: Record<string, string>;
	/**
	 * Relative path to a module whose default export is the `BunPlugin[]` for
	 * `Bun.build`. A path, not the plugins: the CLI imports this config at
	 * runtime and would ship whatever the plugins import.
	 */
	plugins?: string;
	/** Global option builders (shown on every command). */
	globals?: Record<string, GenericBuilderInternals>;
	/** Branding/curation for the root help screen and interactive browser. */
	help?: HelpBranding;
	/** Audiences whose commands exist for this run. Defaults to `["public"]`. */
	audiences?: () => Audience[];
	/** Whether this run is inside a cloud workspace; commands tagged `sandbox: false` are hidden there. */
	sandbox?: () => boolean;
}

export async function loadPlugins({
	config,
	root,
}: LoadedConfig): Promise<BunPlugin[]> {
	if (!config.plugins) return [];
	const mod = (await import(resolve(root, config.plugins))) as {
		default: BunPlugin[];
	};
	return mod.default;
}

export function defineConfig(config: CliConfig): CliConfig {
	return config;
}

export interface LoadedConfig {
	config: CliConfig;
	configPath: string;
	root: string;
}

const CONFIG_FILENAME = "cli.config.ts";

export async function loadConfig(cwd: string): Promise<LoadedConfig> {
	let current = resolve(cwd);
	while (true) {
		const candidate = resolve(current, CONFIG_FILENAME);
		if (await Bun.file(candidate).exists()) {
			const mod = (await import(candidate)) as { default: CliConfig };
			return {
				config: mod.default,
				configPath: candidate,
				root: current,
			};
		}
		const parent = dirname(current);
		if (parent === current) break;
		current = parent;
	}
	throw new Error(
		`Could not find ${CONFIG_FILENAME} in ${cwd} or any parent directory`,
	);
}
