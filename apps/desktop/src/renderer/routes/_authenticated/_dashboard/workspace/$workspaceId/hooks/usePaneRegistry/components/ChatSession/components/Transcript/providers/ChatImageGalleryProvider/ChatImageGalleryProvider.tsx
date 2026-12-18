import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { GalleryImage } from "../../utils/galleryImages";
import { ChatImageGalleryOverlay } from "./components/ChatImageGalleryOverlay";

type ChatImageGallery = {
	open: (image: GalleryImage) => void;
	registerThumbnail: (id: string, element: HTMLElement | null) => void;
};

type Shown = {
	image: GalleryImage;
	/** False for an image outside `images`, which the overlay shows alone. */
	listed: boolean;
};

const ChatImageGalleryContext = createContext<ChatImageGallery>({
	open: () => {},
	registerThumbnail: () => {},
});

/**
 * One preview overlay for every image under it. A thumbnail opens it on its
 * own image and the overlay steps through `images` in order, whether or not
 * the neighbouring thumbnails are mounted.
 */
export function ChatImageGalleryProvider({
	children,
	images,
}: {
	images: readonly GalleryImage[];
	children: ReactNode;
}) {
	const [current, setCurrent] = useState<Shown | null>(null);
	const [isOpen, setIsOpen] = useState(false);
	const openerId = useRef<string | null>(null);
	const thumbnails = useRef(new Map<string, HTMLElement>());
	const imagesRef = useRef(images);
	imagesRef.current = images;

	const open = useCallback((image: GalleryImage) => {
		openerId.current = image.id;
		setCurrent({
			image,
			listed: imagesRef.current.some((listed) => listed.id === image.id),
		});
		setIsOpen(true);
	}, []);
	const registerThumbnail = useCallback(
		(id: string, element: HTMLElement | null) => {
			if (element) thumbnails.current.set(id, element);
			else thumbnails.current.delete(id);
		},
		[],
	);
	const value = useMemo(
		() => ({ open, registerThumbnail }),
		[open, registerThumbnail],
	);

	const index = current
		? images.findIndex((image) => image.id === current.image.id)
		: -1;
	const gone = isOpen && current?.listed === true && index === -1;
	useEffect(() => {
		if (gone) setIsOpen(false);
	}, [gone]);
	const shown = images[index] ?? current?.image;
	const neighbour = (delta: number) =>
		index === -1 || images.length < 2
			? undefined
			: images[(index + delta + images.length) % images.length];
	const step = (delta: number) => {
		const next = neighbour(delta);
		if (next) setCurrent({ image: next, listed: true });
	};
	const focusOnClose = () =>
		(shown && thumbnails.current.get(shown.id)) ??
		(openerId.current ? thumbnails.current.get(openerId.current) : null);

	return (
		<ChatImageGalleryContext.Provider value={value}>
			{children}
			{shown && (
				<ChatImageGalleryOverlay
					focusOnClose={focusOnClose}
					image={shown}
					next={neighbour(1)}
					onClose={() => setIsOpen(false)}
					onNext={() => step(1)}
					onPrevious={() => step(-1)}
					open={isOpen && !gone}
					position={index === -1 ? undefined : { index, total: images.length }}
					previous={neighbour(-1)}
				/>
			)}
		</ChatImageGalleryContext.Provider>
	);
}

export function useChatImageGallery(): ChatImageGallery {
	return useContext(ChatImageGalleryContext);
}
