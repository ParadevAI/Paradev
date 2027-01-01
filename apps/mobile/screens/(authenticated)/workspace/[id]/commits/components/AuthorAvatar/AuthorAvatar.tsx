import { useMemo } from "react";
import { useOrgMembers } from "@/screens/(authenticated)/hooks/useOrgMembers";
import { AuthorAvatarImage } from "./components/AuthorAvatarImage";

// GitHub noreply addresses encode the account: `<id>+<login>@` (current) or
// `<login>@` (legacy) — both resolve to an avatar URL without any lookup.
const GITHUB_NOREPLY =
	/^(?:(\d+)\+)?([A-Za-z0-9-]+)@users\.noreply\.github\.com$/;

function githubAvatarUrl(email: string): string | null {
	const match = GITHUB_NOREPLY.exec(email);
	if (!match) return null;
	const [, id, login] = match;
	return id
		? `https://avatars.githubusercontent.com/u/${id}?s=72`
		: `https://github.com/${login}.png?size=72`;
}

/**
 * Commit-author avatar: an org member's Superset avatar matched by email,
 * then by exact display name (git emails rarely match account emails), then
 * GitHub noreply-derived URLs, else an initial.
 */
export function AuthorAvatar({
	name,
	email,
	size = 18,
}: {
	name: string;
	// Optional at runtime: hosts older than the authorEmail field omit it.
	email: string | undefined;
	size?: number;
}) {
	const members = useOrgMembers();

	const url = useMemo(() => {
		const normalizedEmail = (email ?? "").trim().toLowerCase();
		const normalizedName = name.trim().toLowerCase();
		const byEmail = normalizedEmail
			? members.find(
					(member) => member.user.email.toLowerCase() === normalizedEmail,
				)
			: undefined;
		const byName =
			normalizedName.length > 0
				? members.find(
						(member) =>
							member.user.name.trim().toLowerCase() === normalizedName,
					)
				: undefined;
		return (
			byEmail?.user.image ??
			byName?.user.image ??
			(normalizedEmail ? githubAvatarUrl(normalizedEmail) : null)
		);
	}, [members, email, name]);

	return <AuthorAvatarImage name={name} url={url} size={size} />;
}
