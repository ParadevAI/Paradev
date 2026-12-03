/**
 * Builds an environment image FROM the base image by digest: the checkout and
 * its dependencies, split so no compressed layer comes near the registry's
 * limits. The registry cache keeps a source-only change to one layer.
 */
import { createHash } from "node:crypto";
import {
	copyFileSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import { SANDBOX_PATHS, SANDBOX_USER } from "@superset/shared/sandbox/contract";
import { loginToRegistry } from "../registry";
import { PARTS } from "./split-parts";

/** Documented VCR limits; an upload request over 2 GiB is refused as well. */
export const MAX_LAYER_BYTES = 2e9;
export const MAX_IMAGE_BYTES = 15e9;

export function environmentDockerfile(baseRef: string): string {
	const { workspace, home } = SANDBOX_PATHS;
	const owner = `--chown=${SANDBOX_USER}:${SANDBOX_USER}`;
	const copies = Array.from({ length: PARTS }, (_, i) => [
		`COPY --from=deps ${owner} /parts/${i + 1}/home/ ${home}/`,
		`COPY --from=deps ${owner} /parts/${i + 1}/ws/ ${workspace}/`,
	]).flat();
	return `FROM ${baseRef} AS deps
USER root
RUN install -d -o ${SANDBOX_USER} -g ${SANDBOX_USER} /parts
USER ${SANDBOX_USER}
WORKDIR ${workspace}
COPY ${owner} manifests/ ${workspace}/
COPY split-parts.ts /tmp/split-parts.ts
RUN CI=1 bun install --frozen-lockfile --ignore-scripts && bun /tmp/split-parts.ts ${workspace} ${home} /parts

FROM ${baseRef}
${copies.join("\n")}
COPY ${owner} src/ ${workspace}/
RUN cd ${workspace} && bun run postinstall && rm -rf ${home}/.cache/electron
`;
}

function sh(command: string, cwd?: string): string {
	const run = Bun.spawnSync(["bash", "-c", `set -euo pipefail; ${command}`], {
		cwd,
	});
	if (run.exitCode !== 0)
		throw new Error(
			`${command.slice(0, 60)}: ${run.stderr.toString().trim().slice(-1500)}`,
		);
	return run.stdout.toString();
}

/** Why the registry or a create would refuse the image; empty when it is within the limits. */
export function layerProblems(manifest: {
	layers?: Array<{ size: number }>;
}): string[] {
	const layers = manifest.layers ?? [];
	const problems = layers.flatMap(({ size }, i) =>
		size >= MAX_LAYER_BYTES
			? [`layer ${i + 1} is ${(size / 1e9).toFixed(2)} GB`]
			: [],
	);
	const total = layers.reduce((sum, { size }) => sum + size, 0);
	if (total >= MAX_IMAGE_BYTES)
		problems.push(`the image is ${(total / 1e9).toFixed(2)} GB`);
	return problems;
}

/**
 * Builds the image of `commitSha` FROM the base `baseTag` names now, and
 * pushes it under `tag` in the base's repository, so the base layers are not
 * uploaded again. Throws when it is over the limits. Returns its digest.
 */
export async function buildEnvironmentImage(args: {
	checkout: string;
	commitSha: string;
	/** The origin the boot expects, so it fetches into this checkout instead of cloning again. */
	repoUrl: string;
	baseTag: string;
	tag: string;
	cacheTag: string;
}): Promise<string> {
	const repository = `${await loginToRegistry()}/${SANDBOX_IMAGE_NAME}`;
	const inspect = (ref: string) =>
		sh(`docker buildx imagetools inspect --raw "${ref}"`);
	const baseDigest = createHash("sha256")
		.update(inspect(`${repository}:${args.baseTag}`))
		.digest("hex");
	const context = mkdtempSync(join(tmpdir(), "environment-image-"));
	const cache = `type=registry,ref=${repository}:${args.cacheTag}`;
	try {
		// src/: the commit alone, with a shallow .git; manifests/: only what `bun install` reads.
		sh(
			`git init -q src && cd src
git fetch -q --depth 1 "file://${args.checkout}" ${args.commitSha}
git checkout -q --detach FETCH_HEAD && rm .git/FETCH_HEAD && git remote add origin ${args.repoUrl}
mkdir ../manifests
git ls-files -z -- package.json '*/package.json' bun.lock bunfig.toml 'patches/*' .npmrc .bun-version | tar --null -T - -cf - | tar -C ../manifests -xf -`,
			context,
		);
		copyFileSync(
			join(import.meta.dir, "split-parts.ts"),
			join(context, "split-parts.ts"),
		);
		writeFileSync(
			join(context, "Dockerfile"),
			environmentDockerfile(`${repository}@sha256:${baseDigest}`),
		);
		sh(
			`docker buildx build --platform linux/amd64 --provenance=false --sbom=false \
--output type=image,name=${repository}:${args.tag},push=true,oci-mediatypes=true,compression=zstd,compression-level=3,force-compression=true \
--cache-from ${cache} --cache-to ${cache},mode=max,image-manifest=true,oci-mediatypes=true,compression=zstd,force-compression=true \
--metadata-file "${context}/metadata.json" "${context}"`,
		);
		const digest = JSON.parse(
			readFileSync(join(context, "metadata.json"), "utf8"),
		)["containerimage.digest"];
		if (!digest) throw new Error("the build reported no image digest");
		const problems = layerProblems(
			JSON.parse(inspect(`${repository}@${digest}`)),
		);
		if (problems.length)
			throw new Error(`over the registry's limits: ${problems.join("; ")}`);
		return digest;
	} finally {
		rmSync(context, { recursive: true, force: true });
	}
}
