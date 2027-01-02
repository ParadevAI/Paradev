import { parseArgs } from "node:util";
import { SANDBOX_WORKSPACE_DRIVE_PATTERN } from "@superset/shared/sandbox/contract";
import { z } from "zod";

const { values } = parseArgs({
	options: {
		workspace: { type: "string" },
		drive: { type: "string" },
		apply: { type: "boolean" },
		help: { type: "boolean" },
	},
});

if (values.help) {
	console.log(`bun packages/trpc/scripts/recover-workspace-drive.ts --workspace UUID --drive DRIVE_NAME [--apply]
Only for an asleep workspace with a missing sandbox and a confirmed damaged drive.
Default: copy the read-only snapshot, verify a writable remount, then discard the test drive.
--apply: repeat the checks and switch to the copy. Unreplayed journal writes may be lost.
A fork of the original is kept under normal leftover retention (seven days).`);
} else {
	const workspace = z.string().uuid().parse(values.workspace);
	const drive = z
		.string()
		.regex(SANDBOX_WORKSPACE_DRIVE_PATTERN)
		.parse(values.drive);
	const { recoverWorkspaceDrive } = await import(
		"../src/router/cloud-workspace/recover-drive"
	);
	await recoverWorkspaceDrive(workspace, drive, values.apply ?? false);
	console.log(
		values.apply
			? "Installed recovery drive"
			: "Verified copy and writable remount",
	);
}
