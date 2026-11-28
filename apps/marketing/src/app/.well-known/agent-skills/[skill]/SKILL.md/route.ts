import {
	fetchSkill,
	isSkillName,
	legacySkillTarget,
} from "@/lib/skills-source";

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ skill: string }> },
) {
	const { skill } = await params;
	const target = legacySkillTarget(skill);
	if (target) {
		return Response.redirect(
			new URL(`/.well-known/agent-skills/${target}/SKILL.md`, request.url),
			308,
		);
	}
	if (!isSkillName(skill)) {
		return new Response("Not found", { status: 404 });
	}
	const content = await fetchSkill(skill);
	if (!content) {
		return new Response("Skill source unavailable", { status: 503 });
	}
	return new Response(content, {
		headers: {
			"content-type": "text/markdown; charset=utf-8",
			"Cache-Control": "public, max-age=3600, s-maxage=3600",
		},
	});
}
