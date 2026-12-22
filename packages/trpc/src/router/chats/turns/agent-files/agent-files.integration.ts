import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const { db } = await import("@superset/db/client");
const {
	chatsAgentFiles,
	chatsAgents,
	chatsGroups,
	chatsJobs,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { localBox } = await import("@superset/dev-runtime/localBox");
const { eq } = await import("drizzle-orm");
const {
	copiedAgentFiles,
	copyAgentFiles,
	dropAgentFilesCopy,
	forgetCopiedRules,
} = await import("./agent-files");
const { stopIfIdle } = await import("../engine");
const { memoryBoxes } = await import("../scripted");

type TurnDeps = import("../engine").TurnDeps;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const CHAT = crypto.randomUUID();
const OTHER_CHAT = crypto.randomUUID();
const DEV = crypto.randomUUID();
const box = localBox();
let duringRead: () => Promise<unknown> = async () => {};

const inBox = (text: string) =>
	text.replace(/(?<=")\/agent(?=["/])/g, box.dirs.agent);
const boxes = memoryBoxes({
	commands: () => ({
		...box.commands,
		run: async (call) => {
			await duringRead();
			return box.commands.run({
				...call,
				env: Object.fromEntries(
					Object.entries(call.env).map(([name, value]) => [name, inBox(value)]),
				),
			});
		},
	}),
});
const deps = {
	boxes,
	boxApiUrl: "",
	idleTimeoutMs: 0,
	runner: {
		start: async () => {},
		cancel: async () => {},
		busy: async () => false,
	},
	turnRuns: { wakeQueued: async () => true },
} as unknown as TurnDeps;

function writeAgentFile(path: string, content: string) {
	const full = join(box.dirs.agent, path);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}

const copied = async (chat = CHAT) => {
	const files = await copiedAgentFiles(DEV, chat);
	return (
		files &&
		Object.fromEntries(files.map(({ path, content }) => [path, content]))
	);
};

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Files Org", slug: `files-${ORG}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `files-${OWNER}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsGroups).values(
		[CHAT, OTHER_CHAT].map((id) => ({
			id,
			organizationId: ORG,
			kind: "group" as const,
			title: "Files",
			createdBy: OWNER,
		})),
	);
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		name: "Files",
		color: "#F2B23E",
		ownerUserId: OWNER,
	});
});

beforeEach(async () => {
	duringRead = async () => {};
	await db.delete(chatsAgentFiles).where(eq(chatsAgentFiles.agentId, DEV));
	await db.delete(chatsTurns).where(eq(chatsTurns.agentId, DEV));
	await db.delete(chatsJobs).where(eq(chatsJobs.agentId, DEV));
	rmSync(box.dirs.agent, { recursive: true, force: true });
	writeAgentFile("AGENTS.md", "Track rent.");
	writeAgentFile(`rules/${CHAT}.md`, "Be short.");
	writeAgentFile(`rules/${OTHER_CHAT}.md`, "Be formal.");
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	rmSync(dirname(box.dirs.agent), { recursive: true, force: true });
});

test("a chat's turn gets the Dev's files and that chat's rules only", async () => {
	expect(await copied()).toBeNull();
	await copyAgentFiles(deps, DEV);
	expect(await copied()).toEqual({
		"AGENTS.md": "Track rent.",
		[`rules/${CHAT}.md`]: "Be short.",
	});
});

test("files read before a tool used the box do not become the copy", async () => {
	duringRead = () => dropAgentFilesCopy(DEV);
	await copyAgentFiles(deps, DEV);
	expect(await copied()).toBeNull();
});

test("while another turn or a command uses the box, the files are not copied", async () => {
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: DEV,
			groupId: CHAT,
			prompt: "go",
			status: "running",
			boxId: "box_1",
		})
		.returning({ id: chatsTurns.id });
	await copyAgentFiles(deps, DEV);
	expect(await copied()).toBeNull();

	await db
		.update(chatsTurns)
		.set({ status: "ended" })
		.where(eq(chatsTurns.id, turn?.id ?? ""));
	await db.insert(chatsJobs).values({
		id: crypto.randomUUID(),
		kind: "shell",
		agentId: DEV,
		groupId: CHAT,
		status: "running",
	});
	await copyAgentFiles(deps, DEV);
	expect(await copied()).toBeNull();
});

test("the idle stop copies the files again before it stops the box", async () => {
	await boxes.wake(DEV, { boxId: "box_1", credential: "", env: {} });
	await copyAgentFiles(deps, DEV);
	await db
		.update(chatsAgents)
		.set({ status: "idle", lastActiveAt: new Date(0) })
		.where(eq(chatsAgents.id, DEV));
	writeAgentFile("AGENTS.md", "Track rent and power.");

	expect(await stopIfIdle(deps, DEV)).toBe(true);

	expect(await copied()).toMatchObject({
		"AGENTS.md": "Track rent and power.",
	});
});

test("a file with a character Postgres refuses leaves no copy", async () => {
	writeAgentFile("AGENTS.md", "Track\0rent.");
	await copyAgentFiles(deps, DEV);
	expect(await copied()).toBeNull();
});

test("a chat's rules leave the copy with the chat", async () => {
	await copyAgentFiles(deps, DEV);
	await forgetCopiedRules([DEV], CHAT);
	expect(await copied()).toEqual({ "AGENTS.md": "Track rent." });
	expect(await copied(OTHER_CHAT)).toHaveProperty([`rules/${OTHER_CHAT}.md`]);
});
