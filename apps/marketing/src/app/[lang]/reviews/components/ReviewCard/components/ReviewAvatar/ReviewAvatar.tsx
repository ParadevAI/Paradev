"use client";

import Image from "next/image";
import { useState } from "react";

function getInitials(name: string) {
	return name
		.split(" ")
		.map((part) => part[0])
		.join("")
		.toUpperCase()
		.slice(0, 2);
}

export function ReviewAvatar({ src, name }: { src?: string; name: string }) {
	const [failed, setFailed] = useState(false);

	if (failed || !src) {
		return (
			<div
				aria-hidden
				className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted font-medium text-muted-foreground text-xs"
			>
				{getInitials(name)}
			</div>
		);
	}

	return (
		<Image
			ref={(image) => {
				if (image?.complete && image.naturalWidth === 0) setFailed(true);
			}}
			src={src}
			alt=""
			width={32}
			height={32}
			onError={() => setFailed(true)}
			className="size-8 shrink-0 rounded-full object-cover"
		/>
	);
}
