import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../db";
import * as schema from "../db/schema";
import {
	initTerminalBaseEnv,
	resetTerminalBaseEnvForTests,
} from "../terminal/env";
import { resolveAcpLaunch } from "./acpLaunch";
import { clearAgentCliCache } from "./agentCli";

const AGENT = "00000000-0000-0000-0000-0000000000a1";

describe.skipIf(process.platform === "win32")(
	"resolveAcpLaunch with agent args",
	() => {
		const previousHome = process.env.SUPERSET_HOME_DIR;
		let home = "";

		beforeEach(() => {
			home = mkdtempSync(join(tmpdir(), "acp-launch-args-"));
			process.env.SUPERSET_HOME_DIR = home;
			for (const binary of ["claude", "codex"])
				writeFileSync(join(home, binary), "#!/bin/sh\necho 99.0.0\n", {
					mode: 0o755,
				});
			initTerminalBaseEnv({ PATH: `${home}:/usr/bin:/bin`, HOME: home });
			clearAgentCliCache();
		});

		afterEach(() => {
			if (previousHome === undefined) delete process.env.SUPERSET_HOME_DIR;
			else process.env.SUPERSET_HOME_DIR = previousHome;
			resetTerminalBaseEnvForTests();
			clearAgentCliCache();
			rmSync(home, { recursive: true, force: true });
		});

		function launch(
			command: "claude" | "codex",
			args: string[],
			{ presetId = "custom", env = {} } = {},
		) {
			const db = drizzle(new Database(":memory:"), { schema });
			migrate(db, {
				migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
			});
			db.insert(schema.hostAgentConfigs)
				.values({
					id: AGENT,
					presetId,
					label: "Custom",
					command,
					argsJson: JSON.stringify(args),
					promptTransport: "argv",
					promptArgsJson: "[]",
					envJson: JSON.stringify(env),
					displayOrder: 0,
				})
				.run();
			return resolveAcpLaunch(db as unknown as HostDb, {
				harness: `${command}-acp`,
				cwd: home,
				scopeId: "",
				sessionId: "s1",
				agentConfigId: AGENT,
			});
		}

		it("hands a custom claude agent's args to the claude executable", async () => {
			const { sessionMeta, args } = await launch("claude", [
				"--settings",
				"/work/settings.json",
			]);
			expect(sessionMeta).toEqual({
				claudeCode: {
					options: { executableArgs: ["--settings", "/work/settings.json"] },
				},
			});
			expect(args).not.toContain("--settings");
		});

		it("leaves the permission mode and the conversation to the chat", async () => {
			const { sessionMeta } = await launch("claude", [
				"--dangerously-skip-permissions",
				"--continue",
				"-c",
				"--model",
				"opus",
			]);
			expect(sessionMeta).toEqual({
				claudeCode: { options: { executableArgs: ["--model", "opus"] } },
			});
		});

		it("does not forward a built-in agent's args", async () => {
			const { sessionMeta } = await launch("claude", ["--verbose"], {
				presetId: "claude",
			});
			expect(sessionMeta).toBeUndefined();
		});

		it("turns a custom codex agent's config flags into CODEX_CONFIG", async () => {
			writeFileSync(
				join(home, "work.config.toml"),
				'model = "from-profile"\n[model_providers.acme]\nname = "Acme"\n',
			);
			const { env } = await launch(
				"codex",
				[
					"--yolo",
					"--profile",
					"work",
					"-c",
					'model_providers.acme.base_url="http://localhost:1/v1"',
					"--config=model_provider=acme",
					"--enable",
					"web_search",
					"-m",
					"acme-large",
				],
				{
					env: { CODEX_HOME: home, CODEX_CONFIG: '{"personality":"friendly"}' },
				},
			);
			expect(JSON.parse(env.CODEX_CONFIG ?? "")).toEqual({
				personality: "friendly",
				model: "acme-large",
				model_provider: "acme",
				model_providers: {
					acme: { name: "Acme", base_url: "http://localhost:1/v1" },
				},
				features: { web_search: true },
			});
		});

		it("sets no CODEX_CONFIG for a codex agent without config flags", async () => {
			const { env } = await launch("codex", ["--yolo"]);
			expect(env.CODEX_CONFIG).toBeUndefined();
		});
	},
);
