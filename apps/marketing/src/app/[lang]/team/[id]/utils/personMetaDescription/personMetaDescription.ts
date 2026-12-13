import { BRAND } from "@superset/shared/brand";
import { fitMetaDescription } from "@/lib/meta-description";
import type { Person } from "@/lib/people";
import { getTeamBioText } from "../../../../utils/teamBio";

export function personMetaDescription(
	person: Pick<
		Person,
		"name" | "role" | "bio" | "twitter" | "github" | "linkedin"
	>,
): string {
	const hasLinks = Boolean(person.twitter || person.github || person.linkedin);
	return fitMetaDescription([
		`Meet ${person.name}, ${person.role} at ${BRAND.NAME}.`,
		person.bio && getTeamBioText(person.bio),
		[
			hasLinks && "Find their social links and meet the rest of the team.",
			"Meet the rest of the team.",
		],
	]);
}
