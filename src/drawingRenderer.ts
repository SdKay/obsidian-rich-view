export interface BoundingBox {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** A hit-tested shape: id/link plus panEl-relative pixel bounds. */
export interface ShapeHit {
	id: string;
	link: string | null;
	bounds: { x: number; y: number; w: number; h: number };
}

/**
 * Format-agnostic contract drawingViewer.ts depends on instead of a
 * concrete renderer class — the seam for adding renderers for other vector
 * "infinite canvas" formats (e.g. CAD) later without touching the viewer's
 * HUD / pan-zoom / magnifier frame, which only ever talks to a drawing
 * through this interface. `GraphRenderer` (drawio/@maxgraph) and
 * `VisioRenderer` are the implementations today.
 *
 * Coordinate conventions:
 *   - "graph coords": raw units as stored in the source file
 *   - "display offset": screen-pixel equivalent = graph-translate * scale
 */
export interface DrawingRenderer {
	/** Load (or replace) the diagram content; returns its bounding box. */
	load(content: string): BoundingBox;
	/**
	 * Like load(), but restores the current pan/zoom afterwards — used for
	 * soft-reloads (external file edits) where the user's view must survive
	 * the reimport.
	 */
	loadPreserveView(content: string): BoundingBox;
	/** Auto-fit the diagram to fill cw×ch pixels, centred with padding. */
	autoFit(cw: number, ch: number, bbox: BoundingBox): void;
	/**
	 * How tall the diagram is, in px, once `autoFit` has fitted it to cw×ch, margin included; 0 when it has no size.
	 * Lets a frame be only as tall as what is drawn.
	 */
	fittedHeight(cw: number, ch: number, bbox: BoundingBox): number;
	/**
	 * The CSS transform, relative to how the diagram is drawn now (fitted to `from`), that puts it where a fresh fit to
	 * `to` would. For showing a diagram follow a viewport that is being resized without redrawing it on every step.
	 * Measured the same way as `autoFit`, so letting go and fitting for real does not move anything.
	 */
	previewFit(from: { width: number; height: number }, to: { width: number; height: number }, bbox: BoundingBox): { scale: number; tx: number; ty: number };
	/** Centre the diagram in cw×ch at a fixed zoom level (no scaling to fit). */
	centerAtZoom(zoomPct: number, cw: number, ch: number, bbox: BoundingBox): void;
	/**
	 * Set view from user-visible values (zoom %, screen-pixel offsets).
	 * displayX/Y = translate * scale (same units as the code block's saved offset).
	 */
	setViewFromDisplay(zoomPct: number, displayX: number, displayY: number): void;
	/** Current scale (1.0 = 100%). */
	getScale(): number;
	/** Current translate expressed as screen-pixel offset. */
	getDisplayOffset(): { x: number; y: number };
	/** Call `callback` whenever the view scale or translate changes. */
	onViewChange(callback: () => void): void;
	/**
	 * Return the shape (id/link/bounds) at panEl-relative pixel coordinates,
	 * for hover highlighting — any non-layer shape, not just linked ones.
	 */
	getShapeAt(px: number, py: number): ShapeHit | null;
	/**
	 * Where the shape with this id is on screen, in the same panEl-relative pixels `getShapeAt` reports,
	 * or null when the current page has no such shape. Used to mark a search hit.
	 */
	getShapeBounds(id: string): ShapeHit['bounds'] | null;
	/**
	 * Font size of the shape's text in diagram units (not scaled by the current zoom), or null when the shape
	 * is unknown or has no text size. Used to pick a zoom at which a hit reads like body text.
	 */
	getShapeFontSize(id: string): number | null;
	/** Return the link href for the shape at panEl-relative coordinates, or null. */
	getLinkAt(px: number, py: number): string | null;
	destroy(): void;
}
