"use client";

import { useLingui } from "@lingui/react/macro";
import {
	type PagePresenceViewer,
	type PresenceVisitor,
	presencePeople,
} from "@superset/shared/page-presence";
import { useMemo } from "react";
import { PresenceStack } from "../../../PresenceStack";

interface PagePresenceStackViewProps {
	visitors: PresenceVisitor[];
	viewers: PagePresenceViewer[];
	viewerId: string | undefined;
	now: Date;
	onOpenPerson?: (userId: string) => void;
}

export function PagePresenceStackView({
	visitors,
	viewers,
	viewerId,
	now,
	onOpenPerson,
}: PagePresenceStackViewProps) {
	const { t } = useLingui();
	const people = useMemo(
		() =>
			presencePeople(
				visitors,
				viewers,
				(number) =>
					number ? t({ message: `Guest ${number}` }) : t({ message: "Guest" }),
				now.getTime(),
			),
		[visitors, viewers, t, now],
	);
	return (
		<PresenceStack
			people={people}
			viewerId={viewerId}
			now={now}
			overflowLabel={t({ message: "Show everyone who opened this page" })}
			onOpenPerson={onOpenPerson}
		/>
	);
}
