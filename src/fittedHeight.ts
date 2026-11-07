/** The least a frame is made, matching the drag handle's own floor (resizeHandle.ts). */
const MIN_FRAME_HEIGHT = 120;

/**
 * Room a file tab leaves free along its bottom edge. Obsidian's own status bar floats over the window's bottom-right
 * corner and takes no room, so a frame running down to the tab's edge has its buttons hidden under it. The bar measured
 * 31 px high; this adds a little for themes and font sizes that make it taller.
 */
export const BOTTOM_RESERVE = 36;

/**
 * The height a frame needs to hold its content and the status bar, never more than `available` less `reserve`. The content size is
 * whatever the viewer drew it at; the rule does not depend on what kind of file that is. Returns `available` when the
 * content has no usable size, so a viewer that has not drawn yet does not collapse its frame.
 */
export function fittedFrameHeight(input: { available: number; content: number; bar: number; reserve?: number }): number {
	const { available, content, bar } = input;
	if (!(available > 0)) return available;
	const room = Math.max(0, available - (input.reserve ?? 0));
	if (!Number.isFinite(content) || content <= 0) return room;
	const wanted = Math.ceil(content + bar);
	return Math.min(room, Math.max(MIN_FRAME_HEIGHT, wanted));
}
