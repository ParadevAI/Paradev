import { describe, expect, test } from "bun:test";
import { type DockerCli, dockerBoxes } from "./docker-boxes";

const AGENT = "11111111-1111-1111-1111-111111111111";
const PROXY = `paradev-dev-proxy-${AGENT}`;
const RUNNER = `paradev-dev-box-${AGENT}`;

/** Docker with one Dev's two containers. `onRun` may make another wake's containers appear first. */
function fakeDocker(
	opts: { onRun?: (name: string) => void; onInspect?: () => void } = {},
) {
	const containers = new Map<string, { boxId?: string }>();
	const calls: string[] = [];
	const docker: DockerCli = async (args) => {
		calls.push(args.slice(0, 2).join(" "));
		const [command] = args;
		if (command === "inspect") {
			opts.onInspect?.();
			const box = containers.get(args.at(-1) ?? "");
			return box
				? { ok: true, stdout: `true ${box.boxId ?? ""}`, stderr: "" }
				: { ok: false, stdout: "", stderr: "No such object" };
		}
		if (command === "port") {
			return containers.has(PROXY)
				? { ok: true, stdout: "127.0.0.1:5555", stderr: "" }
				: { ok: false, stdout: "", stderr: "No such container" };
		}
		if (command === "rm") {
			for (const name of args.slice(2)) containers.delete(name);
			return { ok: true, stdout: "", stderr: "" };
		}
		if (command === "run" && args[1] === "-d") {
			const name = args[args.indexOf("--name") + 1] ?? "";
			opts.onRun?.(name);
			if (containers.has(name))
				return {
					ok: false,
					stdout: "",
					stderr: `Conflict. The container name "/${name}" is already in use`,
				};
			const label = args[args.indexOf("--label") + 1];
			containers.set(name, { boxId: label?.split("=")[1] });
			return { ok: true, stdout: "id", stderr: "" };
		}
		return { ok: true, stdout: "", stderr: "" };
	};
	return { docker, containers, calls };
}

const wakeOpts = (boxId: string) => ({ boxId, credential: "c", env: {} });

describe("dockerBoxes", () => {
	test("a running container is a box only while its runner answers", async () => {
		const fake = fakeDocker();
		fake.containers.set(PROXY, {});
		fake.containers.set(RUNNER, { boxId: "box_1" });
		let answers = false;
		const boxes = dockerBoxes({
			image: "img",
			upstreamUrl: "http://api",
			docker: fake.docker,
			healthy: async () => answers,
		});
		expect(await boxes.status(AGENT)).toBeNull();
		answers = true;
		expect(await boxes.status(AGENT)).toEqual({
			id: "box_1",
			url: "http://127.0.0.1:5555",
		});
	});

	test("a wake that finds a running box whose runner is still starting waits for it, and does not restart it", async () => {
		const fake = fakeDocker();
		fake.containers.set(PROXY, {});
		fake.containers.set(RUNNER, { boxId: "box_1" });
		let checks = 0;
		const boxes = dockerBoxes({
			image: "img",
			upstreamUrl: "http://api",
			docker: fake.docker,
			healthy: async () => ++checks > 2,
			sleep: async () => {},
		});
		expect((await boxes.wake(AGENT, wakeOpts("box_2"))).id).toBe("box_1");
		expect(checks).toBe(3);
		expect(fake.calls.filter((call) => call.startsWith("rm"))).toEqual([]);
	});

	test("a wake whose proxy name another wake took first waits for that wake's runner", async () => {
		let inspectsLeft = Number.POSITIVE_INFINITY;
		const fake = fakeDocker({
			onRun: (name) => {
				if (name === PROXY && !fake.containers.has(PROXY)) {
					fake.containers.set(PROXY, {});
					inspectsLeft = 3;
				}
			},
			onInspect: () => {
				if (--inspectsLeft === 0)
					fake.containers.set(RUNNER, { boxId: "box_other" });
			},
		});
		const boxes = dockerBoxes({
			image: "img",
			upstreamUrl: "http://api",
			docker: fake.docker,
			healthy: async () => true,
			sleep: async () => {},
		});
		expect((await boxes.wake(AGENT, wakeOpts("box_mine"))).id).toBe(
			"box_other",
		);
	});

	test("a command whose box stops under it fails with a plain reason", async () => {
		const exits = [
			{ ok: false, stdout: "", stderr: "" },
			{ ok: false, stdout: "", stderr: "", signal: "SIGTERM" },
			{
				ok: false,
				stdout: "",
				stderr: `Error response from daemon: container ${RUNNER} is not running`,
			},
		];
		const boxes = dockerBoxes({
			image: "img",
			upstreamUrl: "http://api",
			docker: async () => exits.shift() ?? { ok: true, stdout: "", stderr: "" },
		});
		const run = () =>
			boxes.commands(AGENT).run({ script: "", env: {}, timeoutMs: 1000 });
		await expect(run()).rejects.toThrow(
			"the box stopped while the command ran",
		);
		await expect(run()).rejects.toThrow("the command did not end in 1000 ms");
		await expect(run()).rejects.toThrow("the box is not running");
	});
});
