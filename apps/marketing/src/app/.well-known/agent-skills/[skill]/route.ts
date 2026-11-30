import { skillArchiveResponse } from "@/lib/skills-source";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ skill: string }> },
) {
	const { skill } = await params;
	return skillArchiveResponse(skill);
}
