/**
 * Builds the sandbox image and pushes it to Vercel Container Registry, where
 * Sandbox.create() pulls it by repository name.
 *
 *   bun run image             build linux/amd64 and push
 *   bun run image --dry       print the Dockerfile only
 *   bun run image --local     build into the local Docker daemon as
 *                             superset-sandbox:local (the boot-twice test)
 *
 * The image is the OS, the toolchain, the desktop packages and the sandbox
 * user; everything of ours arrives through the bundle, which the build
 * installs at /opt/superset/bundle/<sha>/ and runs once, so a fresh box
 * boots with every hash sidecar and step marker already matching. Nothing
 * here downloads without a checksum: apt verifies its packages, the bundle
 * verifies its assets, and the vendor repositories are keyed.
 *
 * Needs Docker with Buildx and, for a push, VERCEL_SANDBOX_TOKEN,
 * VERCEL_SANDBOX_TEAM_ID and VERCEL_SANDBOX_PROJECT_ID: the push logs itself in.
 */
import {
	cpSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	SANDBOX_PATHS,
	SANDBOX_PORTS,
	SANDBOX_USER,
} from "@superset/shared/sandbox/contract";
import { type BuiltBundle, buildBundle, PACKAGE_ROOT } from "./build";
import { loginToRegistry } from "./registry";

const REPO_ROOT = join(PACKAGE_ROOT, "..", "..");
const IMAGE_TAG = process.env.SANDBOX_IMAGE_TAG ?? "latest";
const LOCAL_IMAGE = "superset-sandbox:local";

// The repo pins bun once, in .bun-version; a sandbox on any other version
// rejects the frozen lockfile and every dependency install fails.
const BUN_VERSION = readFileSync(
	join(REPO_ROOT, ".bun-version"),
	"utf8",
).trim();
const GO_VERSION = "1.27.1";
/** Pinned by `bun run assets go`; verified before the tarball is unpacked. */
const GO_SHA256 =
	"63d339f0da5ab53635a56f2490a7984dfe12dfcff22ad749f63edaf590168445";
const GH_VERSION = "2.106.0";
// cli.github.com's apt repo keeps only the newest gh, so pin the release asset instead.
const GH_SHA256 =
	"d76d387b8fe7619b9b7bfdf40883fa2b38f6e80cf773a3f4b1fcd5e8070ab346";

const BASE_IMAGE =
	"node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f";
const DEBIAN_SNAPSHOT = "20261201T000000Z";

function aptList(name: string): string {
	return readFileSync(
		join(
			PACKAGE_ROOT,
			"bundle",
			"rootfs",
			"usr",
			"local",
			"share",
			"superset",
			`${name}.Aptfile`,
		),
		"utf8",
	)
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith("#"))
		.join(" ");
}

export function dockerfile(bundle: BuiltBundle): string {
	const bundleDir = `${SANDBOX_PATHS.bundleRoot}/${bundle.sha256}`;
	return `FROM ${BASE_IMAGE}
ENV DEBIAN_FRONTEND=noninteractive
RUN sed -i -E 's|^URIs: http://deb.debian.org/(debian(-security)?)$|URIs: http://snapshot.debian.org/archive/\\1/${DEBIAN_SNAPSHOT}|' /etc/apt/sources.list.d/debian.sources \\
 && [ "$(grep -c '^URIs: http://snapshot.debian.org/' /etc/apt/sources.list.d/debian.sources)" = 2 ] \\
 && printf 'Acquire::Check-Valid-Until "false";\\nAcquire::Retries "5";\\n' > /etc/apt/apt.conf.d/99snapshot
RUN apt-get update && apt-get install -y --no-install-recommends ${aptList("base")} \\
 && apt-get install -y --no-install-recommends ${aptList("toolchain")} \\
 && apt-get install -y ${aptList("desktop")} \\
 && update-alternatives --install /usr/bin/clang clang /usr/bin/clang-16 100 --slave /usr/bin/clang++ clang++ /usr/bin/clang++-16 \\
 && rm -rf /var/lib/apt/lists/*
# Docker, the GitHub CLI and Go from their vendors: Debian's lag by years.
RUN install -m 0755 -d /etc/apt/keyrings \\
 && curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc \\
 && echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian bookworm stable" > /etc/apt/sources.list.d/docker.list \\
 && apt-get update && apt-get install -y --no-install-recommends docker-ce=5:29.10.1-1~debian.12~bookworm docker-ce-cli=5:29.10.1-1~debian.12~bookworm containerd.io=2.4.2-4~debian.12~bookworm docker-buildx-plugin=0.39.1-1~debian.12~bookworm docker-compose-plugin=5.8.1-1~debian.12~bookworm \\
 && sed -i -E 's|^URIs: http://snapshot.debian.org/archive/([a-z-]+)/.*$|URIs: http://deb.debian.org/\\1|' /etc/apt/sources.list.d/debian.sources \\
 && rm /etc/apt/apt.conf.d/99snapshot && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL -o /tmp/go.tgz https://go.dev/dl/go${GO_VERSION}.linux-amd64.tar.gz \\
 && echo "${GO_SHA256}  /tmp/go.tgz" | sha256sum -c - \\
 && tar -C /usr/local -xzf /tmp/go.tgz && rm /tmp/go.tgz
RUN curl -fsSL -o /tmp/gh.deb https://github.com/cli/cli/releases/download/v${GH_VERSION}/gh_${GH_VERSION}_linux_amd64.deb \\
 && echo "${GH_SHA256}  /tmp/gh.deb" | sha256sum -c - \\
 && dpkg -i /tmp/gh.deb && rm /tmp/gh.deb
RUN npm install -g bun@${BUN_VERSION} --no-audit --no-fund && bun --version
# The sandbox user: the reference and the platform's own images run as one
# with passwordless sudo; root is the boot runner only.
# The base image ships a \`node\` user on uid 1000; ours takes that uid.
RUN userdel -r node 2>/dev/null; useradd -m -u 1000 -s /bin/bash -d ${SANDBOX_PATHS.home} ${SANDBOX_USER} \\
 && install -d -o ${SANDBOX_USER} -g ${SANDBOX_USER} ${SANDBOX_PATHS.workspace} ${SANDBOX_PATHS.state} ${SANDBOX_PATHS.logs} \\
 && install -d ${SANDBOX_PATHS.bundleRoot} ${SANDBOX_PATHS.hostRoot} ${SANDBOX_PATHS.media} ${SANDBOX_PATHS.steps} \
 && install -d -o ${SANDBOX_USER} -g ${SANDBOX_USER} /etc/superset
# The bundle: installed at its hash, run once so a fresh box has nothing to do.
COPY bundle/ ${bundleDir}/
RUN chmod 755 ${bundleDir}/setup && ln -s ${bundleDir} ${SANDBOX_PATHS.bundleRoot}/current \\
 && echo ${bundle.sha256} > ${SANDBOX_PATHS.bundleRoot}/current.bundle-hash \\
 && ${bundleDir}/setup apply-rootfs \\
 && echo ${bundle.sha256} > ${SANDBOX_PATHS.bundleRoot}/rootfs.bundle-hash \\
 && ${bundleDir}/setup sync-assets \\
 && for step in ${bundle.steps.map((s) => s.name).join(" ")}; do ${bundleDir}/setup run-step $step || exit 1; done \\
 && rm -rf /var/lib/apt/lists/*
RUN node=${SANDBOX_PATHS.hostRoot}/current/node; [ -x "$node" ] || node=node \\
 && install -d -o ${SANDBOX_USER} -g ${SANDBOX_USER} ${SANDBOX_PATHS.compileCache} \\
 && for run in fill check; do timeout 60 runuser -u ${SANDBOX_USER} -- env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_DEBUG_NATIVE=COMPILE_CACHE "$node" --import ${SANDBOX_PATHS.compileCacheImport} ${SANDBOX_PATHS.hostRoot}/current/host-service.js > /tmp/compile-cache.log 2>&1 || true; done \\
 && grep -q 'host-service.js was accepted' /tmp/compile-cache.log && rm /tmp/compile-cache.log
ENV NODE_ENV=production
EXPOSE ${SANDBOX_PORTS.hostService} ${SANDBOX_PORTS.desktop}
USER ${SANDBOX_USER}
WORKDIR ${SANDBOX_PATHS.workspace}
# No ENTRYPOINT: the platform runs none for custom images. The control plane
# runs /usr/local/bin/superset-boot as root through the sandbox API.
`;
}

type HistoryLayer = { CreatedBy: string; Size: string };

const DOCKER_UNITS: Record<string, number> = {
	B: 1,
	kB: 1e3,
	KB: 1e3,
	MB: 1e6,
	GB: 1e9,
	TB: 1e12,
};

function parseDockerSize(size: string): number {
	const match = /^([\d.]+)\s*([kKMGT]?B)?$/.exec(size.trim());
	if (!match) throw new Error(`unreadable layer size: ${size}`);
	return Number(match[1]) * (DOCKER_UNITS[match[2] ?? "B"] ?? 1);
}

function formatBytes(bytes: number): string {
	if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
	if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
	if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} kB`;
	return `${bytes} B`;
}

/** Renders `docker history --format '{{json .}}'` output, one JSON object per line, as a size table. */
export function formatImageReport(history: string): string {
	const layers = history
		.split("\n")
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line) as HistoryLayer)
		.map((layer) => ({
			bytes: parseDockerSize(layer.Size),
			command: layer.CreatedBy.replace(/\s+/g, " ").trim(),
		}));
	const total = layers.reduce((sum, layer) => sum + layer.bytes, 0);
	const rows = layers.map(
		({ bytes, command }) =>
			`${formatBytes(bytes).padStart(10)}  ${command.length > 90 ? `${command.slice(0, 89)}…` : command}`,
	);
	return [`image size: ${formatBytes(total)}`, ...rows].join("\n");
}

function printImageReport(image: string): void {
	const history = Bun.spawnSync(
		[
			"docker",
			"history",
			"--no-trunc",
			"--human=false",
			"--format",
			"{{json .}}",
			image,
		],
		{ stdout: "pipe", stderr: "inherit" },
	);
	if (history.exitCode !== 0)
		throw new Error(`docker history exited ${history.exitCode}`);
	console.log(formatImageReport(history.stdout.toString()));
}

function assembleContext(bundle: BuiltBundle): string {
	const context = mkdtempSync(join(tmpdir(), "superset-sandbox-image-"));
	cpSync(bundle.dir, join(context, "bundle"), { recursive: true });
	writeFileSync(join(context, "Dockerfile"), dockerfile(bundle));
	return context;
}

/** Builds the image from a built bundle; pushes unless `local`. Returns the image reference. */
export async function buildImage(
	bundle: BuiltBundle,
	options: { local: boolean; tag?: string },
): Promise<string> {
	const local = options.local;
	const imageRef = `${SANDBOX_IMAGE_NAME}:${options.tag ?? IMAGE_TAG}`;
	const context = assembleContext(bundle);
	try {
		const command = local
			? [
					"docker",
					"buildx",
					"build",
					"--platform",
					"linux/amd64",
					"--load",
					"-t",
					LOCAL_IMAGE,
					context,
				]
			: [
					"docker",
					"buildx",
					"build",
					"--platform",
					"linux/amd64",
					"--output",
					`type=image,name=${await loginToRegistry()}/${imageRef},push=true,oci-mediatypes=true,compression=zstd,compression-level=3,force-compression=true`,
					context,
				];
		console.log(
			`building bundle ${bundle.sha256.slice(0, 12)} into ${local ? LOCAL_IMAGE : imageRef}`,
		);
		const build = Bun.spawnSync(command, {
			stdout: "inherit",
			stderr: "inherit",
		});
		if (build.exitCode !== 0)
			throw new Error(`image build exited ${build.exitCode}`);
		console.log(`built: ${local ? LOCAL_IMAGE : imageRef}`);
		if (local) printImageReport(LOCAL_IMAGE);
		return local ? LOCAL_IMAGE : imageRef;
	} finally {
		rmSync(context, { recursive: true, force: true });
	}
}

/** Points `to` at the manifest `from` names, in the registry; nothing is rebuilt or re-pushed. */
export async function retagImage(from: string, to: string): Promise<void> {
	const repository = `${await loginToRegistry()}/${SANDBOX_IMAGE_NAME}`;
	const retag = Bun.spawnSync(
		[
			"docker",
			"buildx",
			"imagetools",
			"create",
			"--tag",
			`${repository}:${to}`,
			`${repository}:${from}`,
		],
		{ stdout: "inherit", stderr: "inherit" },
	);
	if (retag.exitCode !== 0)
		throw new Error(`retag ${from} -> ${to} exited ${retag.exitCode}`);
}

if (import.meta.main) {
	const bundle = buildBundle();
	if (process.argv.includes("--dry")) {
		console.log(dockerfile(bundle));
		process.exit(0);
	}
	await buildImage(bundle, { local: process.argv.includes("--local") });
}
