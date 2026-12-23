import { APIError, Drive, type NetworkPolicy, Sandbox } from "@vercel/sandbox";
import { env } from "../../env";

export const DEV_BOX_RUNNER_PORT = 7700;
/** The tag a Dev's sandbox carries its box id in. */
export const DEV_BOX_ID_TAG = "box";
const KIND_TAG = { kind: "dev" };

interface CommandParams {
	cmd: string;
	args: string[];
	env: Record<string, string>;
	cwd: string;
	signal?: AbortSignal;
}

/** The parts of a sandbox the driver uses. Tests use a fake. */
export interface DevBoxSandbox {
	status: string;
	tags?: Record<string, string>;
	expiresAt?: Date;
	domain(port: number): string;
	writeFiles(files: { path: string; content: Buffer }[]): Promise<void>;
	/** The file's bytes as they come; null when it is not there. */
	readFile(file: { path: string }): Promise<AsyncIterable<Uint8Array> | null>;
	runCommand(params: CommandParams & { detached: true }): Promise<unknown>;
	runCommand(params: CommandParams): Promise<{
		exitCode: number;
		stdout(): Promise<string>;
		stderr(): Promise<string>;
	}>;
	stop(): Promise<unknown>;
	delete(): Promise<void>;
}

export interface DevBoxCreate {
	name: string;
	image: string;
	region: string;
	driveName: string;
	/** The box this sandbox is, tagged on it. Unset for one that only mounts the Dev's folder. */
	boxId?: string;
	timeoutMs: number;
	vcpus: number;
	networkPolicy: NetworkPolicy;
}

/** Vercel Sandbox and Drives behind the few calls the driver makes. */
export interface DevBoxSandboxApi {
	/** The named sandbox, running or not. Null when there is none. */
	get(name: string): Promise<DevBoxSandbox | null>;
	create(input: DevBoxCreate): Promise<DevBoxSandbox>;
	/** Deletes the named Drive. One that does not exist is already gone. */
	deleteDrive(name: string): Promise<void>;
}

const isNotFound = (error: unknown) =>
	error instanceof APIError && error.response.status === 404;

type Region = NonNullable<Parameters<typeof Drive.getOrCreate>[0]>["region"];

/**
 * Vercel Sandbox and Drives for Devs' boxes. A Dev's sandbox is not
 * persistent, so no call here can resume one: a stopped box is replaced.
 */
export function devBoxSandboxApi(): DevBoxSandboxApi {
	const credentials = {
		token: env.VERCEL_SANDBOX_TOKEN,
		teamId: env.VERCEL_SANDBOX_TEAM_ID,
		projectId: env.VERCEL_SANDBOX_PROJECT_ID,
	};
	return {
		async get(name) {
			try {
				return (await Sandbox.get({
					...credentials,
					name,
					resume: false,
				})) as unknown as DevBoxSandbox;
			} catch (error) {
				if (isNotFound(error)) return null;
				throw error;
			}
		},
		async create(input) {
			const drive = await Drive.getOrCreate({
				...credentials,
				name: input.driveName,
				region: input.region as Region,
			});
			return (await Sandbox.create({
				...credentials,
				name: input.name,
				image: input.image,
				region: input.region as Region,
				ports: [DEV_BOX_RUNNER_PORT],
				timeout: input.timeoutMs,
				resources: { vcpus: input.vcpus },
				// What must outlive the box is on the Drive. The rest starts from the image each wake.
				persistent: false,
				mounts: { "/agent": drive },
				tags: {
					...KIND_TAG,
					...(input.boxId ? { [DEV_BOX_ID_TAG]: input.boxId } : {}),
				},
				networkPolicy: input.networkPolicy,
			})) as unknown as DevBoxSandbox;
		},
		async deleteDrive(name) {
			try {
				await (await Drive.get({ ...credentials, name })).delete();
			} catch (error) {
				if (!isNotFound(error)) throw error;
			}
		},
	};
}
