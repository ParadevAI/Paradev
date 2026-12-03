import { Snapshot } from "@vercel/sandbox";
const c = { token: process.env.VERCEL_TOKEN!, teamId: process.env.VERCEL_ORG_ID!, projectId: process.env.OVL_PROJECT_ID ?? "" };
const id = process.argv[2]; if (!id || id !== process.env.OVL_SPIKE_SNAPSHOT) throw new Error("only the spike's own snapshot, named in OVL_SPIKE_SNAPSHOT");
const s: any = await (Snapshot as any).get({ ...c, snapshotId: id }); await s.delete(); console.log("deleted", id);
