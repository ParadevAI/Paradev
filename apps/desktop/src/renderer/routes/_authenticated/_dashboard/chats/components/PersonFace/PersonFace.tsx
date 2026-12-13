import { Avatar } from "@superset/ui/atoms/Avatar";
import type { ComponentProps } from "react";
import { useOrganizationPeople } from "renderer/routes/_authenticated/_dashboard/hooks/useOrganizationPeople";

interface PersonFaceProps {
	personId: string | null | undefined;
	name: string;
	size: ComponentProps<typeof Avatar>["size"];
}

/** A person's profile image, or their initials when they have none. */
export function PersonFace({ personId, name, size }: PersonFaceProps) {
	const { people } = useOrganizationPeople();
	const image = people.find((person) => person.id === personId)?.image;
	return <Avatar size={size} fullName={name} image={image ?? null} />;
}
