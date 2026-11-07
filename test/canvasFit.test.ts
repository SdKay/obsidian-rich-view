import { describe, expect, it } from 'vitest';
import { CANVAS_FIT_MARGIN, canvasFitScale, canvasFittedHeight } from '../src/canvasFit';

describe('canvasFitScale', () => {
	it('is limited by the width when the drawing is wider than the viewport is, relative to their heights', () => {
		// 1000 wide viewport, 800 high; drawing 2000 x 500: width gives (1000-40)/2000 = 0.48, height gives (800-40)/500 = 1.52.
		expect(canvasFitScale({ width: 1000, height: 800 }, { width: 2000, height: 500 })).toBeCloseTo(0.48, 5);
	});

	it('is limited by the height when the drawing is taller than the viewport is', () => {
		expect(canvasFitScale({ width: 1000, height: 400 }, { width: 500, height: 1000 })).toBeCloseTo(0.36, 5);
	});

	it('never magnifies a small drawing more than 2 times', () => {
		expect(canvasFitScale({ width: 2000, height: 2000 }, { width: 10, height: 10 })).toBe(2);
	});

	it('is 1 for a drawing with no size, so nothing divides by zero', () => {
		expect(canvasFitScale({ width: 1000, height: 800 }, { width: 0, height: 100 })).toBe(1);
		expect(canvasFitScale({ width: 1000, height: 800 }, { width: 100, height: 0 })).toBe(1);
	});
});

describe('canvasFittedHeight', () => {
	it('is the drawing\'s height at the fitted scale plus the margin on both sides', () => {
		const viewport = { width: 1000, height: 800 };
		const content = { width: 2000, height: 500 };
		expect(canvasFittedHeight(viewport, content)).toBeCloseTo(500 * 0.48 + 2 * CANVAS_FIT_MARGIN, 5);
	});

	it('is the whole viewport height when the height is what limits the scale', () => {
		expect(canvasFittedHeight({ width: 1000, height: 400 }, { width: 500, height: 1000 })).toBeCloseTo(400, 5);
	});

	it('does not grow past the viewport, whatever the drawing', () => {
		for (const c of [{ width: 5, height: 5 }, { width: 3000, height: 100 }, { width: 100, height: 3000 }]) {
			expect(canvasFittedHeight({ width: 1000, height: 800 }, c)).toBeLessThanOrEqual(800 + 1e-9);
		}
	});

	it('is 0 for a drawing with no size, meaning "nothing drawn yet"', () => {
		expect(canvasFittedHeight({ width: 1000, height: 800 }, { width: 0, height: 0 })).toBe(0);
	});
});

import { canvasPreviewTransform } from '../src/canvasFit';

describe('canvasPreviewTransform: keeping a fitted drawing fitted while the viewport is being resized', () => {
	// The drawing was fitted to this viewport; its committed scale is what canvasFitScale gave.
	const content = { width: 2000, height: 500 };
	const from = { width: 1000, height: 800 };
	const committed = canvasFitScale(from, content);

	it('is no change at all when the viewport did not change', () => {
		const t = canvasPreviewTransform(from, from, content, committed);
		expect(t.scale).toBeCloseTo(1, 9);
		expect(t.tx).toBeCloseTo(0, 9);
		expect(t.ty).toBeCloseTo(0, 9);
	});

	it('only moves the drawing, without scaling it, when the width is what limits the scale and the height changes', () => {
		// 2000 x 500 in 1000 wide: width decides, so a shorter viewport changes nothing about the scale.
		const to = { width: 1000, height: 400 };
		const t = canvasPreviewTransform(from, to, content, committed);
		expect(t.scale).toBeCloseTo(1, 9);
		expect(t.tx).toBeCloseTo(0, 9);
		expect(t.ty).toBeCloseTo((400 - 800) / 2, 9); // the drawing stays centred
	});

	it('scales with the height when the height is what limits the scale', () => {
		const tall = { width: 500, height: 1000 };
		const viewport = { width: 1000, height: 400 };
		const scaleNow = canvasFitScale(viewport, tall);
		const smaller = { width: 1000, height: 300 };
		const t = canvasPreviewTransform(viewport, smaller, tall, scaleNow);
		expect(t.scale).toBeCloseTo(canvasFitScale(smaller, tall) / scaleNow, 9);
		expect(t.scale).toBeLessThan(1);
	});

	it('ends up where a real fit to the new viewport would put the drawing', () => {
		// The preview applied to the committed layout must land on the same spot as a fresh fit: that is what makes
		// letting go a no-op the eye cannot see.
		const to = { width: 1000, height: 300 };
		const t = canvasPreviewTransform(from, to, content, committed);
		const fresh = canvasFitScale(to, content);
		expect(committed * t.scale).toBeCloseTo(fresh, 9);
		// The drawing's centre, committed: the middle of the old viewport. After the preview: the middle of the new one.
		expect(t.scale * (from.width / 2) + t.tx).toBeCloseTo(to.width / 2, 6);
		expect(t.scale * (from.height / 2) + t.ty).toBeCloseTo(to.height / 2, 6);
	});

	it('is the identity for a drawing with no size, so nothing is thrown off by a bad measurement', () => {
		expect(canvasPreviewTransform(from, { width: 1000, height: 300 }, { width: 0, height: 0 }, 1)).toEqual({ scale: 1, tx: 0, ty: 0 });
	});
});
