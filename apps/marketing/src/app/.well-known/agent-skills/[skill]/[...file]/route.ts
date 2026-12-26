import { skillResponse } from "@/lib/skills-source";

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ skill: string; file: string[] }> },
) {
	const { skill, file } = await params;
	return skillResponse(request, skill, file.join("/"));
}
