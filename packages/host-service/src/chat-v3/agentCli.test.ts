import { afterEach, describe, expect, it } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cliFloor } from "./acpCatalogue";
import {
	agentCliUnsupported,
	chatAgentCommand,
	clearAgentCliCache,
	resolveAgentCli,
} from "./agentCli";

it("uses the SDK executable only for native Claude chat launches", () => {
	expect(chatAgentCommand("claude-code", "wrapper", "sdk")).toBe("sdk");
	expect(chatAgentCommand("claude-acp", "wrapper", "sdk")).toBe("wrapper");
	expect(chatAgentCommand("codex", "wrapper", "sdk")).toBe("wrapper");
});

describe("agentCliUnsupported", () => {
	it("names the version to install when nothing is found", () => {
		const message = agentCliUnsupported({
			binary: "codex",
			minVersion: "0.160.0",
			found: null,
			upgrade: "npm i -g @openai/codex@latest",
		});
		expect(message).toContain("codex was not found");
		expect(message).toContain("0.160.0");
		expect(message).toContain("npm i -g @openai/codex@latest");
	});

	it("names both versions when one is too old", () => {
		const message = agentCliUnsupported({
			binary: "gemini",
			minVersion: "0.62.0",
			found: "0.2.1",
			upgrade: "npm i -g @google/gemini-cli@latest",
		});
		expect(message).toContain("0.62.0 or newer");
		expect(message).toContain("0.2.1 is installed");
	});

	it("omits an upgrade command it was not given", () => {
		expect(
			agentCliUnsupported({
				binary: "opencode",
				minVersion: "1.15.5",
				found: "1.0.0",
			}),
		).not.toContain("Upgrade with");
	});
});

describe("claude hints", () => {
	const claude = { binary: "claude", ...cliFloor("claude-acp") };

	it("installs a missing claude without npm", () => {
		const message = agentCliUnsupported({ ...claude, found: null });
		expect(message).toContain("Install with: ");
		expect(message).toContain("claude.ai/install");
		expect(message).not.toContain("npm");
	});

	it("still upgrades an old claude the way it was installed", () => {
		const message = agentCliUnsupported({ ...claude, found: "2.0.0" });
		expect(message).toContain(
			"Upgrade with: npm i -g @anthropic-ai/claude-code@latest",
		);
	});
});

describe("resolveAgentCli", () => {
	const dirs: string[] = [];
	afterEach(() => {
		clearAgentCliCache();
		for (const dir of dirs.splice(0))
			rmSync(dir, { recursive: true, force: true });
	});

	it("sees an update made right after a too-old version was rejected", async () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-cli-"));
		dirs.push(dir);
		const binary = join(dir, "paradev-test-agent");
		const install = (version: string) => {
			writeFileSync(binary, `#!/bin/sh\necho ${version}\n`);
			chmodSync(binary, 0o755);
		};
		const resolve = () =>
			resolveAgentCli({
				binary: "paradev-test-agent",
				minVersion: "2.0.0",
				env: async () => ({ PATH: dir }),
			});

		install("1.0.0");
		await expect(resolve()).rejects.toThrow("1.0.0 is installed");
		install("2.1.0");
		expect((await resolve()).version).toBe("2.1.0");
	});

	it("rejects an unrelated binary of the same name when verify fails", async () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-cli-"));
		dirs.push(dir);
		const binary = join(dir, "fx");
		writeFileSync(
			binary,
			'#!/bin/sh\nif [ "$1" = "--version" ]; then echo 39.0.0; exit 0; fi\necho "JSON viewer" >&2\nexit 1\n',
		);
		chmodSync(binary, 0o755);

		await expect(
			resolveAgentCli({
				binary: "fx",
				minVersion: "0.0.21",
				install: "curl -fsSL https://fx.sh/setup.sh | bash",
				verify: { args: ["acp", "--help"], match: /ACP server/i },
				env: async () => ({ PATH: dir }),
			}),
		).rejects.toThrow("fx was not found");
	});

	it("reports a verify timeout as a verification failure instead of missing CLI", async () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-cli-"));
		dirs.push(dir);
		const binary = join(dir, "fx");
		writeFileSync(binary, "#!/bin/sh\nexit 0\n");
		chmodSync(binary, 0o755);

		await expect(
			resolveAgentCli({
				binary: "fx",
				minVersion: "0.0.21",
				verify: {
					args: ["acp", "--help"],
					match: /ACP server/i,
				},
				env: async () => ({ PATH: dir }),
				execFile: async (_file, args) => {
					if (args[0] === "--version")
						return { stdout: "0.0.21\n", stderr: "" };
					throw Object.assign(new Error("Command timed out"), { killed: true });
				},
			}),
		).rejects.toThrow("timed out while verifying the CLI");
	});

	it("re-runs verify when the executable at the cached path is replaced", async () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-cli-"));
		dirs.push(dir);
		const binary = join(dir, "fx");
		const options = {
			binary: "fx",
			minVersion: "0.0.21",
			verify: { args: ["acp", "--help"], match: /ACP server/i },
			env: async () => ({ PATH: `${dir}:${process.env.PATH ?? ""}` }),
		};

		writeFileSync(
			binary,
			'#!/bin/sh\nif [ "$1" = "--version" ]; then echo 0.0.21; exit 0; fi\necho "Start an ACP server"\n',
		);
		chmodSync(binary, 0o755);
		expect((await resolveAgentCli(options)).version).toBe("0.0.21");

		rmSync(binary);
		writeFileSync(
			binary,
			'#!/bin/sh\nif [ "$1" = "--version" ]; then echo 39.0.0; exit 0; fi\necho "JSON viewer" >&2\nexit 1\n',
		);
		chmodSync(binary, 0o755);
		await expect(resolveAgentCli(options)).rejects.toThrow("fx was not found");
	});

	it("does not cache an old version against a binary replaced mid-probe", async () => {
		const dir = mkdtempSync(join(tmpdir(), "agent-cli-"));
		dirs.push(dir);
		const binary = join(dir, "fx");
		const options = {
			binary: "fx",
			minVersion: "0.0.21",
			verify: { args: ["acp", "--help"], match: /ACP server/i },
			env: async () => ({ PATH: `${dir}:${process.env.PATH ?? ""}` }),
		};

		writeFileSync(
			binary,
			`#!/bin/sh
if [ "$1" = "--version" ]; then echo 1.0.0; exit 0; fi
cat <<'EOF' > "${binary}.next"
#!/bin/sh
if [ "$1" = "--version" ]; then echo 2.0.0; exit 0; fi
echo "Start an ACP server"
EOF
chmod +x "${binary}.next"
mv "${binary}.next" "${binary}"
echo "Start an ACP server"
`,
		);
		chmodSync(binary, 0o755);

		expect((await resolveAgentCli(options)).version).toBe("1.0.0");
		expect((await resolveAgentCli(options)).version).toBe("2.0.0");
	});
});
