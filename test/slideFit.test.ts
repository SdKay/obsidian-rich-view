import { describe, expect, it } from 'vitest';
import { clampZoomPercent, fitZoomPercent, slideFittedHeight, wheelZoomPercent } from '../src/slideFit';

describe('fitZoomPercent', () => {
	const slide = { width: 960, height: 540 };

	it('is limited by width when the viewport is wide-flat relative to the slide', () => {
		// 16:9 slide in a 500x2000 viewport: width is the constraint.
		expect(fitZoomPercent(slide, { width: 500, height: 2000 })).toBe(Math.round(((500 - 16) / 960) * 100));
	});

	it('is limited by height when the viewport is short — the case the library alone gets wrong', () => {
		expect(fitZoomPercent(slide, { width: 2000, height: 300 })).toBe(Math.round(((300 - 16) / 540) * 100));
	});

	it('falls back to 100 for a degenerate slide size', () => {
		expect(fitZoomPercent({ width: 0, height: 0 }, { width: 800, height: 600 })).toBe(100);
	});

	it('never collapses to zero in a tiny viewport', () => {
		expect(fitZoomPercent(slide, { width: 4, height: 4 })).toBe(10);
	});
});

describe('slideFittedHeight', () => {
	it('is the slide drawn at the zoom it is fitted to, plus the margin on both sides', () => {
		// 4:3 slide in a 997 x 996 stage: width limits, (997 - 16) / 960 = 1.0219 -> 102 %.
		const slide = { width: 960, height: 720 };
		expect(slideFittedHeight(slide, { width: 997, height: 996 })).toBeCloseTo(720 * 1.02 + 16, 5);
	});

	it('uses the zoom as it is rounded for the viewer, not the exact ratio, so the frame is never a pixel short', () => {
		const slide = { width: 960, height: 720 };
		const viewport = { width: 997, height: 996 };
		const exact = ((997 - 16) / 960) * 720 + 16;
		expect(slideFittedHeight(slide, viewport)).not.toBeCloseTo(exact, 3);
		expect(slideFittedHeight(slide, viewport)).toBeCloseTo((fitZoomPercent(slide, viewport) / 100) * 720 + 16, 8);
	});

	it('is the viewport height when the height is what limits the zoom', () => {
		const slide = { width: 960, height: 540 };
		expect(slideFittedHeight(slide, { width: 2000, height: 300 })).toBeCloseTo((284 / 540 * 100 > 0 ? Math.round((284 / 540) * 100) / 100 : 0) * 540 + 16, 5);
	});

	it('does not exceed the viewport by more than the rounding of the zoom', () => {
		const slide = { width: 960, height: 540 };
		expect(slideFittedHeight(slide, { width: 2000, height: 300 })).toBeLessThanOrEqual(300 + 540 * 0.005 + 1e-9);
	});

	it('is 0 for a slide with no size, meaning nothing is drawn', () => {
		expect(slideFittedHeight({ width: 0, height: 0 }, { width: 800, height: 600 })).toBe(0);
		expect(slideFittedHeight({ width: 960, height: -1 }, { width: 800, height: 600 })).toBe(0);
	});
});

describe('wheelZoomPercent', () => {
	it('zooms in on negative delta and out on positive', () => {
		expect(wheelZoomPercent(100, -100)).toBeGreaterThan(100);
		expect(wheelZoomPercent(100, 100)).toBeLessThan(100);
	});

	it('clamps to the allowed range', () => {
		expect(wheelZoomPercent(400, -100)).toBe(400);
		expect(wheelZoomPercent(10, 100)).toBe(10);
		expect(clampZoomPercent(9999)).toBe(400);
	});
});
