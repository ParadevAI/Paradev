import { afterAll, afterEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
	CODEX_IMAGE_ENDPOINT_ENV,
	CODEX_IMAGE_HOOK_PATH,
	CODEX_IMAGE_HOOK_TERMINAL_HEADER,
	getCodexImageHookArgs,
	getCodexImageScriptContent,
} from "./codex-image-hook";

const homeDir = mkdtempSync(path.join(tmpdir(), "codex-image-hook-test-"));
const input = JSON.stringify({ tool_input: { path: "a.png" } });
let server: ReturnType<typeof Bun.serve> | undefined;

function serve(respond: (request: Request) => Response | Promise<Response>) {
	server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: respond });
	return `http://127.0.0.1:${server.port}`;
}

async function runHook(env: Record<string, string>) {
	const hook = Bun.spawn(["bash", "-c", getCodexImageScriptContent()], {
		env: {
			PATH: process.env.PATH ?? "",
			SUPERSET_HOME_DIR: homeDir,
			SUPERSET_TERMINAL_ID: "terminal-test",
			...env,
		},
		stdin: Buffer.from(input),
		stdout: "pipe",
	});
	const output = await new Response(hook.stdout).text();
	return { exitCode: await hook.exited, output: output.trim() };
}

afterEach(() => server?.stop(true));
afterAll(() => rmSync(homeDir, { recursive: true, force: true }));

describe("codex image hook", () => {
	it("sends Codex's input to the host-service and prints the answer", async () => {
		const requests: unknown[] = [];
		const url = serve(async (request) => {
			requests.push([
				new URL(request.url).pathname,
				request.headers.get(CODEX_IMAGE_HOOK_TERMINAL_HEADER),
				await request.text(),
			]);
			return Response.json({ answer: "a|b" });
		});

		expect(
			await runHook({
				SUPERSET_HOST_AGENT_HOOK_URL: `${url}/trpc/notifications.hook`,
			}),
		).toEqual({ exitCode: 0, output: '{"answer":"a|b"}' });
		expect(requests).toEqual([[CODEX_IMAGE_HOOK_PATH, "terminal-test", input]]);
	});

	it("finds the host-service from its manifest when the env has a dead URL", async () => {
		const url = serve(() => Response.json({ answer: "manifest" }));
		mkdirSync(path.join(homeDir, "host", "org"), { recursive: true });
		writeFileSync(
			path.join(homeDir, "host", "org", "manifest.json"),
			JSON.stringify({ endpoint: url }),
		);

		const { output } = await runHook({
			SUPERSET_HOST_AGENT_HOOK_URL:
				"http://127.0.0.1:1/trpc/notifications.hook",
		});
		rmSync(path.join(homeDir, "host"), { recursive: true });
		expect(output).toBe('{"answer":"manifest"}');
	});

	it("finds the host-service in a chat that has no manifest", async () => {
		const url = serve(() => Response.json({ answer: "chat" }));
		const { output } = await runHook({ [CODEX_IMAGE_ENDPOINT_ENV]: url });
		expect(output).toBe('{"answer":"chat"}');
	});

	it("prints nothing when the original image is to be used", async () => {
		const url = serve(() => new Response(null, { status: 204 }));
		expect(
			await runHook({
				SUPERSET_HOST_AGENT_HOOK_URL: `${url}/trpc/notifications.hook`,
			}),
		).toEqual({ exitCode: 0, output: "" });
	});

	it("prints nothing when no host-service answers", async () => {
		expect(await runHook({})).toEqual({ exitCode: 0, output: "" });
	});

	it("trusts the hook with the hash that Codex 0.180 gives it", () => {
		expect(getCodexImageHookArgs().at(-1)).toBe(
			'hooks.state={"/<session-flags>/config.toml:pre_tool_use:0:0"={trusted_hash="sha256:df3a98a135ad6a9c6f39ed7815ba1fe0f24c7348a43747f60d12b5300e271f5b"}}',
		);
	});
});
