import { runScheduledJob } from "@/lib/scheduled-jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Private: only the schedules in vercel.json invoke it, each under its job's name. */
export const POST = (request: Request) =>
	runScheduledJob(request.headers.get("ce-vssschedulename") ?? "");
