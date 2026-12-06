import { receiveQstashJob } from "@/lib/cloud-workspace-jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = (request: Request) =>
	receiveQstashJob(request, "/api/cloud-workspaces/provision");
