import { receiveQstashJob } from "@/lib/cloud-workspace-jobs";

export const dynamic = "force-dynamic";

export const POST = (request: Request) =>
	receiveQstashJob(request, "/api/cloud-workspaces/meter");
