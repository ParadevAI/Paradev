/**
 * Builds the box image for sandboxes and pushes it to the sandbox project's
 * registry: `bun run image:push [tag]`. Prints the reference a deployment
 * takes as `CHATS_BOX_IMAGE`. Needs Docker and the three `VERCEL_SANDBOX_*`
 * values.
 */
import { loginToRegistry } from "../sandbox/src/registry.ts";

const IMAGE_NAME = "paradev-dev-box";

function run(command: string[]) {
	const done = Bun.spawnSync(command, {
		cwd: import.meta.dir,
		stdout: "inherit",
		stderr: "inherit",
	});
	if (done.exitCode !== 0) {
		throw new Error(`${command.slice(0, 2).join(" ")} exited ${done.exitCode}`);
	}
}

const head = Bun.spawnSync(["git", "rev-parse", "--short=12", "HEAD"], {
	cwd: import.meta.dir,
});
const tag = process.argv[2] ?? head.stdout.toString().trim();
if (!tag) throw new Error("no tag: pass one, or run inside the repository");

run(["bun", "build.ts"]);
const reference = `${await loginToRegistry()}/${IMAGE_NAME}:${tag}`;
run([
	"docker",
	"buildx",
	"build",
	"--platform",
	"linux/amd64",
	"--output",
	`type=image,name=${reference},push=true,oci-mediatypes=true,compression=zstd,compression-level=3,force-compression=true`,
	".",
]);
console.log(`pushed: ${reference}`);
console.log(`CHATS_BOX_IMAGE=${IMAGE_NAME}:${tag}`);
