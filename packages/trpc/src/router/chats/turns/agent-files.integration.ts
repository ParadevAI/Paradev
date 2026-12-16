import { afterAll, beforeAll, expect, test } from "bun:test";

const { db, dbWs } = await import("@superset/db/client");
const { chatsAgents, organizations, users } = await import(
	"@superset/db/schema"
);
const { eq } = await import("drizzle-orm");
const { copyReader } = await import("@superset/dev-runtime/agentFiles");
const { ownerNotesPrompt } = await import("@superset/dev-runtime/prompt");
const { readAgentFiles, saveAgentFileChanges, StaleAgentFile, syncAgentFiles } =
	await import("./agent-files");

type AgentFilesBox = import("@superset/dev-runtime/agentFiles").AgentFilesBox;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const DEV = crypto.randomUUID();

function boxWith(agentsMd: string) {
	const calls: string[] = [];
	const box: AgentFilesBox = {
		async fsReadFile({ path }) {
			calls.push(path);
			return { base64: Buffer.from(agentsMd).toString("base64"), size: 1 };
		},
		async fsReadDirectory({ path }) {
			calls.push(path);
			return [];
		},
	};
	return { box, calls };
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Files Org", slug: `files-org-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `files-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "personal",
		name: "Juniper",
		color: "#F2B23E",
		ownerUserId: OWNER,
	});
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	await dbWs.$client.end?.().catch(() => {});
});

test("a turn after an edit to AGENTS.md sees the edit with no box call", async () => {
	await syncAgentFiles(DEV, boxWith("Track bills.").box);
	const edit = boxWith("Track bills and rent.");
	await syncAgentFiles(DEV, edit.box);
	const callsAfterStep = edit.calls.length;

	const [section] = ownerNotesPrompt({
		agentDir: "/agent",
		identity: { kind: "personal", name: "Juniper", ownerName: "Owner" },
		ownerOneToOne: false,
		read: copyReader(await readAgentFiles(DEV)),
	});
	expect(section).toContain("Track bills and rent.");
	expect(edit.calls.length).toBe(callsAfterStep);
});

test("a write with an old version fails", async () => {
	const [file] = await readAgentFiles(DEV);
	if (!file) throw new Error("no copy");
	await saveAgentFileChanges(DEV, [
		{ path: "AGENTS.md", content: "Newer.", version: file.version },
	]);
	await expect(
		saveAgentFileChanges(DEV, [
			{ path: "AGENTS.md", content: "Older.", version: file.version },
		]),
	).rejects.toBeInstanceOf(StaleAgentFile);
	expect(await readAgentFiles(DEV)).toEqual([
		{ path: "AGENTS.md", content: "Newer.", version: file.version + 1 },
	]);
});
