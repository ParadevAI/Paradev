import { expect, test } from "bun:test";
import type {
	DevBoxCreate,
	DevBoxSandbox,
	DevBoxSandboxApi,
} from "../../../lib/sandbox/dev-box-api";
import { BOX_CREDENTIAL_HEADER } from "./box-auth";
import { BOX_SCRIPT_INPUT_ENV } from "./box-scripts";
import { DEV_BOX_NAME_PATTERN, vercelBoxes } from "./vercel-boxes";

const AGENT = "0b8f3c1e-0000-4000-8000-00000000000a";

function fakeApi() {
	const log: string[] = [];
	const sandboxes = new Map<string, DevBoxSandbox & { made: DevBoxCreate }>();
	const commands: { name: string; args: string[]; env: object }[] = [];
	const api: DevBoxSandboxApi = {
		get: async (name) => sandboxes.get(name) ?? null,
		async create(made) {
			log.push(`create ${made.name}`);
			const sandbox = {
				made,
				status: "running",
				tags: made.boxId ? { box: made.boxId } : {},
				domain: (port: number) => `https://${made.name}-${port}.vercel.run/`,
				async writeFiles(files: { path: string }[]) {
					log.push(`write ${files.map((file) => file.path).join(",")}`);
				},
				async runCommand(params: {
					args: string[];
					env: Record<string, string>;
				}) {
					commands.push({ name: made.name, ...params });
					return {
						exitCode: 0,
						stdout: async () => '{"notes.md":"hi"}',
						stderr: async () => "",
					};
				},
				async stop() {
					log.push(`stop ${made.name}`);
					sandbox.status = "stopped";
				},
				async delete() {
					log.push(`delete ${made.name}`);
					sandboxes.delete(made.name);
				},
			} as DevBoxSandbox & { made: DevBoxCreate };
			sandboxes.set(made.name, sandbox);
			return sandbox;
		},
		async deleteDrive(name) {
			log.push(`delete drive ${name}`);
		},
	};
	return { api, log, sandboxes, commands };
}

const boxes = (
	fake: ReturnType<typeof fakeApi>,
	more: Partial<Parameters<typeof vercelBoxes>[0]> = {},
) =>
	vercelBoxes({
		image: "paradev-dev-box:test",
		region: "iad1",
		timeoutMs: 60_000,
		vcpus: 1,
		boxApiUrl: "https://api.example.com/api/chats/box",
		api: fake.api,
		healthy: async () => true,
		sleep: async () => {},
		...more,
	});

const wake = (provider: ReturnType<typeof vercelBoxes>, boxId = "box_1") =>
	provider.wake(AGENT, {
		boxId,
		credential: "the-credential",
		env: { DEV_NAME: "Ada" },
		files: { "notes.md": "hi" },
	});

test("a wake makes the Dev's sandbox with its Drive, and only the API's host gets the credential", async () => {
	const fake = fakeApi();
	const box = await wake(boxes(fake));

	expect(box).toEqual({
		id: "box_1",
		url: `https://dev-box-${AGENT}-7700.vercel.run`,
	});
	const [sandbox] = [...fake.sandboxes.values()];
	expect(sandbox?.made).toMatchObject({
		name: `dev-box-${AGENT}`,
		driveName: `dev-agent-${AGENT}`,
		image: "paradev-dev-box:test",
		networkPolicy: {
			allow: {
				"api.example.com": [
					{
						transform: [
							{ headers: { [BOX_CREDENTIAL_HEADER]: "the-credential" } },
						],
					},
				],
				"*": [],
			},
		},
	});
	expect(DEV_BOX_NAME_PATTERN.test(sandbox?.made.name ?? "")).toBe(true);
	expect(fake.log).toEqual([
		`create dev-box-${AGENT}`,
		"write /agent/notes.md",
	]);
	expect(fake.commands).toEqual([
		expect.objectContaining({
			args: ["/opt/dev/boot.js"],
			env: { DEV_NAME: "Ada", DEV_BOX_ID: "box_1" },
		}),
	]);
});

test("a running box is kept, and a stopped one is replaced", async () => {
	const fake = fakeApi();
	const provider = boxes(fake);
	await wake(provider);
	expect((await wake(provider, "box_2")).id).toBe("box_1");

	await provider.stop(AGENT);
	expect(await provider.status(AGENT)).toBeNull();
	expect((await wake(provider, "box_3")).id).toBe("box_3");
	expect(fake.log.filter((line) => !line.startsWith("write"))).toEqual([
		`create dev-box-${AGENT}`,
		`stop dev-box-${AGENT}`,
		`delete dev-box-${AGENT}`,
		`create dev-box-${AGENT}`,
	]);
});

test("a box whose runner does not come up is stopped", async () => {
	const fake = fakeApi();
	let clock = 0;
	const provider = boxes(fake, {
		healthy: async () => false,
		now: () => clock,
		sleep: async (ms) => {
			clock += ms * 1_000;
		},
	});

	await expect(wake(provider)).rejects.toThrow("did not become healthy");
	expect(fake.log.at(-1)).toBe(`stop dev-box-${AGENT}`);
	expect(await provider.status(AGENT)).toBeNull();
});

test("a running sandbox is a box only while its runner answers, and a stop leaves a file call's sandbox alone", async () => {
	const fake = fakeApi();
	let answers = true;
	const provider = boxes(fake, { healthy: async () => answers });
	await wake(provider);
	expect((await provider.status(AGENT))?.id).toBe("box_1");
	answers = false;
	expect(await provider.status(AGENT)).toBeNull();

	const [sandbox] = [...fake.sandboxes.values()];
	if (sandbox) sandbox.tags = {};
	await provider.stop(AGENT);
	expect(fake.log.filter((line) => line.startsWith("stop"))).toEqual([]);
});

test("a running sandbox whose runner does not answer is replaced, as is one that was aborted", async () => {
	const fake = fakeApi();
	await wake(boxes(fake));
	const made = () =>
		fake.log.filter((line) => line.startsWith("create")).length;
	await wake(boxes(fake, { healthy: async () => made() > 1 }), "box_2");
	const [sandbox] = [...fake.sandboxes.values()];
	if (sandbox) sandbox.status = "aborted";
	await wake(boxes(fake), "box_3");

	expect(fake.log.filter((line) => !line.startsWith("write"))).toEqual([
		`create dev-box-${AGENT}`,
		`stop dev-box-${AGENT}`,
		`delete dev-box-${AGENT}`,
		`create dev-box-${AGENT}`,
		`delete dev-box-${AGENT}`,
		`create dev-box-${AGENT}`,
	]);
});

test("a wake that finds its name taken by another wake's box uses that box", async () => {
	const fake = fakeApi();
	await wake(boxes(fake));
	let looks = 0;
	let clock = 0;
	const late = boxes(
		{
			...fake,
			api: {
				...fake.api,
				get: async (name) => (looks++ === 0 ? null : fake.api.get(name)),
				async create(made) {
					if (fake.sandboxes.has(made.name)) throw new Error("name taken");
					return fake.api.create(made);
				},
			},
		},
		{
			now: () => clock,
			sleep: async (ms) => {
				clock += ms;
			},
		},
	);

	expect((await wake(late, "box_2")).id).toBe("box_1");
	expect(fake.log.filter((line) => line.startsWith("create"))).toEqual([
		`create dev-box-${AGENT}`,
	]);
});

test("a box that never ends is not deleted", async () => {
	const fake = fakeApi();
	let clock = 0;
	const provider = boxes(fake, {
		now: () => clock,
		sleep: async (ms) => {
			clock += ms;
		},
	});
	await wake(provider);
	const [sandbox] = [...fake.sandboxes.values()];
	if (sandbox) sandbox.stop = async () => {};

	await expect(provider.destroy(AGENT)).rejects.toThrow("did not stop");
	expect(fake.log.filter((line) => line.startsWith("delete"))).toEqual([]);
});

test("a stopped Dev's folder is read from a sandbox with no network, which then stops", async () => {
	const fake = fakeApi();
	const provider = boxes(fake);

	expect(await provider.readFiles(AGENT, ["notes.md"], 100)).toEqual({
		"notes.md": "hi",
	});
	const [sandbox] = [...fake.sandboxes.values()];
	expect(sandbox?.made).toMatchObject({ networkPolicy: "deny-all" });
	expect(sandbox?.made.boxId).toBeUndefined();
	expect(fake.commands[0]?.env).toEqual({
		[BOX_SCRIPT_INPUT_ENV]: '{"paths":["notes.md"],"maxBytes":100}',
	});
	expect(fake.log).toEqual([
		`create dev-box-${AGENT}`,
		`stop dev-box-${AGENT}`,
	]);
});

test("outside production the names are apart, and a deleted Dev loses its sandbox and Drive", async () => {
	const fake = fakeApi();
	const provider = boxes(fake, { namespace: "preview" });
	await wake(provider);
	await provider.destroy(AGENT);

	expect(fake.log.filter((line) => !line.startsWith("write"))).toEqual([
		`create dev-preview-box-${AGENT}`,
		`stop dev-preview-box-${AGENT}`,
		`delete dev-preview-box-${AGENT}`,
		`delete drive dev-preview-agent-${AGENT}`,
	]);
	expect(DEV_BOX_NAME_PATTERN.test(`dev-preview-box-${AGENT}`)).toBe(true);
});

test("a wake that finds the box already up, or made by another wake, does not write its files over the Dev's", async () => {
	const fake = fakeApi();
	await wake(boxes(fake));
	await wake(boxes(fake), "box_2");
	let looks = 0;
	const late = boxes({
		...fake,
		api: {
			...fake.api,
			get: async (name) => (looks++ === 0 ? null : fake.api.get(name)),
			async create(made) {
				if (fake.sandboxes.has(made.name)) throw new Error("name taken");
				return fake.api.create(made);
			},
		},
	});
	expect((await wake(late, "box_3")).id).toBe("box_1");
	expect(fake.log.filter((line) => line.startsWith("write"))).toEqual([
		"write /agent/notes.md",
	]);
});

test("a wake replacing a dead box leaves alone the box another wake put in its place", async () => {
	const fake = fakeApi();
	await wake(boxes(fake));
	const [old] = [...fake.sandboxes.values()];
	let replaced = false;
	if (old)
		old.stop = async () => {
			replaced = true;
			await fake.api.create({ ...old.made, boxId: "box_other" });
		};
	const provider = boxes(
		{
			...fake,
			api: {
				...fake.api,
				async create(made) {
					if (fake.sandboxes.has(made.name)) throw new Error("name taken");
					return fake.api.create(made);
				},
			},
		},
		{ healthy: async () => replaced },
	);

	expect((await wake(provider, "box_mine")).id).toBe("box_other");
	expect(fake.log.filter((line) => line.startsWith("delete"))).toEqual([]);
});

test("a box client's script runs in the Dev's running sandbox with node, in its folder and with only the env it is given", async () => {
	const fake = fakeApi();
	const provider = boxes(fake);
	await wake(provider);
	fake.commands.length = 0;
	const commands = provider.commands(AGENT);

	const ran = await commands.run({
		script: "console.log(1)",
		env: { DEV_BOX_INPUT: "{}" },
		timeoutMs: 1_000,
	});
	await commands.run({
		script: "watch()",
		env: {},
		detached: true,
		timeoutMs: 1_000,
	});

	expect(ran).toEqual({ exitCode: 0, stdout: '{"notes.md":"hi"}', stderr: "" });
	expect(fake.commands).toMatchObject([
		{
			args: ["-e", "console.log(1)"],
			env: { DEV_BOX_INPUT: "{}" },
			cwd: "/agent",
		},
		{ args: ["-e", "watch()"], env: {}, detached: true },
	]);
});

test("a box client's call on a Dev with no running sandbox fails and starts none", async () => {
	const fake = fakeApi();
	await expect(
		boxes(fake).commands(AGENT).readFile("/agent/a.txt", 100),
	).rejects.toThrow("is not running");
	expect(fake.log).toEqual([]);
});

test("a read of a file over its limit stops once past it", async () => {
	const fake = fakeApi();
	const provider = boxes(fake);
	await wake(provider);
	let sent = 0;
	let closed = false;
	const [sandbox] = [...fake.sandboxes.values()];
	if (!sandbox) throw new Error("no sandbox");
	sandbox.readFile = async ({ path }) =>
		path === "/agent/none"
			? null
			: (async function* () {
					try {
						for (;;) {
							sent += 40;
							yield Buffer.alloc(40);
						}
					} finally {
						closed = true;
					}
				})();
	const read = await provider.commands(AGENT).readFile("/agent/big", 100);
	expect(read?.length).toBeGreaterThan(100);
	expect(sent).toBe(120);
	expect(closed).toBe(true);
	expect(
		await provider.commands(AGENT).readFile("/agent/none", 100),
	).toBeNull();
});
