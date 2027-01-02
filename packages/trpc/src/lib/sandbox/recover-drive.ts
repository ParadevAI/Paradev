import { randomBytes } from "node:crypto";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	SANDBOX_PATHS,
	sandboxWorkspaceDrive,
} from "@superset/shared/sandbox/contract";
import { Drive, Sandbox, type SandboxRegion } from "@vercel/sandbox";
import { env } from "../../env";
import { deleteOwnDrive, deleteSandbox, waitForDriveDetached } from "./vercel";

const SOURCE = "/mnt/recovery-source";
const TARGET = SANDBOX_PATHS.workspaceDrive;

const checkLayout = `
check_layout() {
	mountpoint -q "$1"
	test -f "$1/owner" && ! test -L "$1/owner" || { echo "Invalid owner file" >&2; exit 1; }
	printf '%s\\n' "$2" | cmp -s - "$1/owner" || { echo "Wrong workspace owner" >&2; exit 1; }
	for dir in home workspace state docker; do
		test -d "$1/$dir" && ! test -L "$1/$dir" || { echo "Invalid $dir directory" >&2; exit 1; }
	done
}
`;

export const COPY_DRIVE = `set -euo pipefail
${checkLayout}
check_layout ${SOURCE} "$1"
mountpoint -q ${TARGET}
findmnt -n -o OPTIONS ${SOURCE} | grep -Eq '(^|,)ro(,|$)'
test -z "$(find ${TARGET} -mindepth 1 -maxdepth 1 ! -name lost+found -print -quit)"
cp -ax --sparse=always ${SOURCE}/. ${TARGET}/
sync -f ${TARGET}
`;

export const VERIFY_DRIVE = `set -euo pipefail
${checkLayout}
check_layout ${TARGET} "$1"
probe=$(mktemp ${TARGET}/.recovery-XXXXXXXX)
rm -- "$probe"
sync -f ${TARGET}
`;

const credentials = () => ({
	token: env.VERCEL_SANDBOX_TOKEN,
	teamId: env.VERCEL_SANDBOX_TEAM_ID,
	projectId: env.VERCEL_SANDBOX_PROJECT_ID,
});

function freshName() {
	return `ws-${randomBytes(12).toString("hex")}`;
}

async function runIsolated(workspaceId: string, target: Drive, source?: Drive) {
	const name = freshName();
	try {
		const sandbox = await Sandbox.create({
			...credentials(),
			name,
			image: SANDBOX_IMAGE_NAME,
			region: target.region as SandboxRegion,
			persistent: false,
			timeout: 30 * 60_000,
			networkPolicy: "deny-all",
			mounts: {
				[TARGET]: { drive: target.name, mode: "read-write" },
				...(source ? { [SOURCE]: source.snapshot() } : {}),
			},
		});
		const result = await sandbox.currentSession().runCommand({
			cmd: "bash",
			args: ["-c", source ? COPY_DRIVE : VERIFY_DRIVE, "recover", workspaceId],
			sudo: true,
		});
		if (result.exitCode !== 0) {
			const detail = (await result.stderr()).trim().slice(-500);
			throw new Error(
				`Drive ${source ? "copy" : "verification"} failed for ${workspaceId} on ${source?.name ?? target.name} (exit ${result.exitCode}): ${JSON.stringify(detail)}`,
			);
		}
	} finally {
		await deleteSandbox(name, { madeByCaller: true });
	}
	if (!(await waitForDriveDetached(target.name))) {
		throw new Error("Recovery drive did not detach");
	}
}

export async function recoverDrive(
	workspaceId: string,
	drive: string,
	install?: (replacement: string, backup: string) => Promise<void>,
) {
	const readSource = () => Drive.get({ ...credentials(), name: drive });
	const source = await readSource();
	if (source.currentSandboxName) throw new Error("Source drive is attached");
	const target = await Drive.getOrCreate({
		...credentials(),
		name: sandboxWorkspaceDrive(freshName()),
		region: source.region as SandboxRegion,
		maxSize: source.maxSize,
	});
	let installing = false;
	try {
		await runIsolated(workspaceId, target, source);
		await runIsolated(workspaceId, target);
		if (!install) return;
		const current = await readSource();
		if (
			current.currentSandboxName ||
			current.driveId !== source.driveId ||
			current.updatedAt.getTime() !== source.updatedAt.getTime()
		) {
			throw new Error("Source drive changed during recovery");
		}
		const backup = await source.fork({
			name: sandboxWorkspaceDrive(freshName()),
		});
		// A lost database response can mean the swap committed. Retention checks ownership before deleting leftovers.
		installing = true;
		await install(target.name, backup.name);
	} finally {
		if (!installing) await deleteOwnDrive(target.name);
	}
}
