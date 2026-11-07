import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => {
	class Component {
		private kids: Component[] = []; private cleanups: (() => void)[] = [];
		register(fn: () => void): void { this.cleanups.push(fn); }
		registerDomEvent(el: EventTarget, type: string, fn: EventListener): void { el.addEventListener(type, fn); this.register(() => el.removeEventListener(type, fn)); }
		addChild<T extends Component>(c: T): T { this.kids.push(c); c.load(); return c; }
		load(): void { (this as unknown as { onload?: () => void }).onload?.(); }
		unload(): void { this.kids.splice(0).forEach(c => c.unload()); this.cleanups.splice(0).forEach(f => f()); (this as unknown as { onunload?: () => void }).onunload?.(); }
	}
	return { Component, setIcon: () => {}, setTooltip: () => {}, getLanguage: () => 'en' };
});

import { ViewerFrame } from '../src/frame/viewerFrame';

function installObsidianDom(): void {
	const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
	proto.addClass = function (this: HTMLElement, ...c: string[]) { this.classList.add(...c); };
	proto.removeClass = function (this: HTMLElement, ...c: string[]) { this.classList.remove(...c); };
	proto.toggleClass = function (this: HTMLElement, c: string, on: boolean) { this.classList.toggle(c, on); };
	proto.setText = function (this: HTMLElement, t: string) { this.textContent = t; };
	proto.empty = function (this: HTMLElement) { this.innerHTML = ''; };
	proto.createDiv = function (this: HTMLElement, o: string | { cls?: string; text?: string } = {}) { const d = document.createElement('div'); const x = typeof o === 'string' ? { cls: o } : o; if (x.cls) d.className = x.cls; if (x.text) d.textContent = x.text; this.appendChild(d); return d; };
	proto.createSpan = function (this: HTMLElement, o: { cls?: string; text?: string; attr?: Record<string, string> } = {}) { const s = document.createElement('span'); if (o.cls) s.className = o.cls; if (o.text) s.textContent = o.text; for (const [k, v] of Object.entries(o.attr ?? {})) s.setAttribute(k, v); this.appendChild(s); return s; };
	Object.defineProperty(HTMLElement.prototype, 'win', { configurable: true, get() { return this.ownerDocument.defaultView; } });
}

// jsdom has no layout engine and so no ResizeObserver; the frame only needs to be able to ask for one.
class StubResizeObserver { observe(): void {} unobserve(): void {} disconnect(): void {} }
vi.stubGlobal('ResizeObserver', StubResizeObserver);

const hooks = { onHeightChange: () => {}, onBodyResize: () => {} };

/** A file tab keeps ONE element for every file it shows; the viewer is rebuilt on it each time. */
describe('ViewerFrame leaves the element it was given as it found it', () => {
	let el: HTMLElement;
	beforeEach(() => { installObsidianDom(); el = document.createElement('div'); el.className = 'view-content rich-view-file'; document.body.replaceChildren(el); });
	const snapshot = (e: HTMLElement) => ({ cls: e.className, style: e.getAttribute('style') ?? '' });

	it('removes the classes and styles it added when it is unloaded', () => {
		const before = snapshot(el);
		const frame = new ViewerFrame(el, 0, hooks);
		frame.load();
		frame.followContent();
		frame.unload();
		expect(snapshot(el)).toEqual(before);
	});

	it('removes a height the user dragged, so the next file does not start from it', () => {
		const frame = new ViewerFrame(el, 0, hooks);
		frame.load();
		frame.followContent();
		el.style.setProperty('height', '336px');
		el.classList.add('is-resizing');
		frame.unload();
		expect(el.style.height).toBe('');
		expect(el.classList.contains('is-resizing')).toBe(false);
	});

	it('removes the height the frame itself fitted to the content', () => {
		const frame = new ViewerFrame(el, 0, hooks);
		frame.load();
		frame.followContent();
		el.style.setProperty('height', '780px');
		frame.unload();
		expect(el.style.height).toBe('');
	});

	it('removes the fullscreen class and the bottom reserve', () => {
		const frame = new ViewerFrame(el, 0, hooks);
		frame.load();
		frame.followContent();
		el.classList.add('is-fullscreen');
		frame.unload();
		expect(el.classList.contains('is-fullscreen')).toBe(false);
		expect(el.style.getPropertyValue('--rich-view-bottom-reserve')).toBe('');
	});

	it('does not remove classes or styles that were there before the frame, and are not the frame\'s', () => {
		el.classList.add('mod-active');
		el.style.setProperty('padding', '0px');
		const frame = new ViewerFrame(el, 0, hooks);
		frame.load();
		frame.unload();
		expect(el.classList.contains('mod-active')).toBe(true);
		expect(el.classList.contains('rich-view-file')).toBe(true);
		expect(el.style.padding).toBe('0px');
	});

	it('gives a second frame on the same element a clean start, as opening another file in the tab does', () => {
		const first = new ViewerFrame(el, 0, hooks);
		first.load();
		first.followContent();
		el.style.setProperty('height', '336px');
		first.unload();
		el.replaceChildren();
		const second = new ViewerFrame(el, 0, hooks);
		second.load();
		second.followContent();
		expect(el.style.height).toBe('');
		second.unload();
	});

	it('puts back the min-height a note\'s block reserved before the viewer existed, which the frame clears while it is up', () => {
		el.style.setProperty('min-height', '400px');
		const frame = new ViewerFrame(el, 0, hooks);
		frame.load();
		expect(el.style.minHeight).toBe('');
		frame.unload();
		expect(el.style.minHeight).toBe('400px');
	});

	it('keeps a frame class the element already had before the frame, as it is not the frame\'s to take away', () => {
		el.classList.add('rich-view-frame');
		const frame = new ViewerFrame(el, 0, hooks);
		frame.load();
		frame.unload();
		expect(el.classList.contains('rich-view-frame')).toBe(true);
	});

	it('restores a height that a note\'s block had given the element before the frame, instead of dropping it', () => {
		el.style.setProperty('height', '500px');
		const frame = new ViewerFrame(el, 400, hooks);
		frame.load();
		frame.unload();
		expect(el.style.height).toBe('500px');
	});
});
