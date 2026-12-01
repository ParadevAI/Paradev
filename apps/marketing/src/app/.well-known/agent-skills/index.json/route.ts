import matter from "gray-matter";
import {
	fetchSkill,
	SKILL_NAMES,
	skillArchive,
	skillArchiveUrl,
} from "@/lib/skills-source";

export async function GET() {
	const skills = (
		await Promise.all(
			SKILL_NAMES.map(async (name) => {
				const [content, archive] = await Promise.all([
					fetchSkill(name),
					skillArchive(name),
				]);
				if (!content || !archive) return null;
				return {
					name,
					type: "archive",
					description: matter(content).data.description,
					url: skillArchiveUrl(name),
					files: archive.paths,
					digest: archive.digest,
				};
			}),
		)
	).filter((skill) => skill !== null);

	if (skills.length === 0) {
		return new Response("Skill source unavailable", { status: 503 });
	}

	return Response.json({
		$schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
		repository: "https://github.com/paradevai/paradev",
		skills,
	});
}
