import { Trans } from "@lingui/react/macro";
import { getFileExtension } from "@superset/shared/media-files";
import { Image } from "expo-image";
import { useState } from "react";
import { imageDataUri } from "@/lib/image-data-uri";
import { FileNotice } from "../FileNotice";

export function FileImage({
	fileName,
	base64,
}: {
	fileName: string;
	base64: string;
}) {
	const [failed, setFailed] = useState(false);
	if (failed || base64 === "") {
		return (
			<FileNotice>
				<Trans>Could not load this file.</Trans>
			</FileNotice>
		);
	}
	return (
		<Image
			accessibilityLabel={fileName}
			contentFit="contain"
			onError={() => setFailed(true)}
			source={{ uri: imageDataUri(base64, getFileExtension(fileName)) }}
			style={{ width: "100%", aspectRatio: 1 }}
		/>
	);
}
