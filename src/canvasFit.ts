export interface Size { width: number; height: number }

/** Room kept between a fitted drawing and the edge of the viewport, on each side, in px. */
export const CANVAS_FIT_MARGIN = 20;
/** A small drawing is not blown up beyond this when fitted. */
const MAX_FIT_SCALE = 2;

/**
 * The scale at which a drawing fits a viewport with its margin: the tighter of the width and the height decides, up to
 * a limit. Both canvas renderers (draw.io, Visio) fit this way, so the rule is written once; a drawing with no size
 * gets 1 so there is nothing to divide by.
 */
export function canvasFitScale(viewport: Size, content: Size): number {
	if (content.width <= 0 || content.height <= 0) return 1;
	return Math.min(
		(viewport.width - CANVAS_FIT_MARGIN * 2) / content.width,
		(viewport.height - CANVAS_FIT_MARGIN * 2) / content.height,
		MAX_FIT_SCALE,
	);
}

/**
 * How tall the drawing is once fitted to this viewport, margin included, so a frame can be only that tall. 0 when the
 * drawing has no size.
 */
export function canvasFittedHeight(viewport: Size, content: Size): number {
	if (content.width <= 0 || content.height <= 0) return 0;
	return content.height * canvasFitScale(viewport, content) + CANVAS_FIT_MARGIN * 2;
}

/**
 * A cheap stand-in for fitting again while the viewport is being resized: the transform, relative to the layout as it
 * was committed for `from`, that puts the drawing where a fresh fit to `to` would. Drawn as a CSS transform it costs
 * nothing, where a real fit redraws the whole drawing on every step; letting go then commits the real fit, which lands
 * on the same spot. `committedScale` is the scale the drawing is drawn at now. The drawing stays centred, as fitting
 * leaves it. The identity for a drawing with no size.
 */
export function canvasPreviewTransform(from: Size, to: Size, content: Size, committedScale: number): { scale: number; tx: number; ty: number } {
	if (content.width <= 0 || content.height <= 0 || !(committedScale > 0)) return { scale: 1, tx: 0, ty: 0 };
	const scale = canvasFitScale(to, content) / committedScale;
	// Scaling about the top-left corner keeps the old centre at scale * old centre; shift so it lands on the new centre.
	return { scale, tx: to.width / 2 - scale * (from.width / 2), ty: to.height / 2 - scale * (from.height / 2) };
}
