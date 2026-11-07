import { describe, expect, it } from 'vitest';
import { BOTTOM_RESERVE, fittedFrameHeight } from '../src/fittedHeight';

const BAR = 28;

describe('fittedFrameHeight', () => {
	it('is the height the content takes plus the bar', () => {
		expect(fittedFrameHeight({ available: 1025, content: 752, bar: BAR })).toBe(780);
	});

	it('never exceeds the height available', () => {
		expect(fittedFrameHeight({ available: 500, content: 900, bar: BAR })).toBe(500);
		expect(fittedFrameHeight({ available: 780, content: 752, bar: BAR })).toBe(780);
	});

	it('fills the height when the content already fills it, as in a wide, low window', () => {
		expect(fittedFrameHeight({ available: 500, content: 472, bar: BAR })).toBe(500);
	});

	it('rounds up to whole pixels so the bottom of the content is never clipped', () => {
		expect(fittedFrameHeight({ available: 1000, content: 200.2, bar: BAR })).toBe(229);
		expect(Number.isInteger(fittedFrameHeight({ available: 1000, content: 99.01, bar: 27.5 }))).toBe(true);
	});

	it('keeps room for the bar and some content even when the content is tiny', () => {
		expect(fittedFrameHeight({ available: 1000, content: 0, bar: BAR })).toBe(1000);
		expect(fittedFrameHeight({ available: 1000, content: -3, bar: BAR })).toBe(1000);
		expect(fittedFrameHeight({ available: 1000, content: NaN, bar: BAR })).toBe(1000);
	});

	it('is the height available when there is nothing to measure yet', () => {
		expect(fittedFrameHeight({ available: 0, content: 300, bar: BAR })).toBe(0);
	});

	it('does not go below the smallest height a frame may have', () => {
		expect(fittedFrameHeight({ available: 1000, content: 10, bar: BAR })).toBe(120);
	});

	describe('with room reserved along the bottom edge', () => {
		it('stops short of the available height by the reserve when the content would fill it', () => {
			expect(fittedFrameHeight({ available: 1025, content: 1000, bar: BAR, reserve: 36 })).toBe(989);
		});

		it('leaves a frame that is already shorter than that alone', () => {
			expect(fittedFrameHeight({ available: 1025, content: 752, bar: BAR, reserve: 36 })).toBe(780);
		});

		it('keeps the reserve free even when nothing is drawn yet', () => {
			expect(fittedFrameHeight({ available: 1025, content: 0, bar: BAR, reserve: 36 })).toBe(989);
		});

		it('never goes negative in a tab shorter than the reserve', () => {
			expect(fittedFrameHeight({ available: 20, content: 500, bar: BAR, reserve: 36 })).toBe(0);
		});

		it('is 36 px, a little over the 31 px the app\'s status bar measured', () => {
			expect(BOTTOM_RESERVE).toBe(36);
			expect(BOTTOM_RESERVE).toBeGreaterThan(31);
		});
	});
});
