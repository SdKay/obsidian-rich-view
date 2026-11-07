import { Component } from 'obsidian';
import { BOTTOM_RESERVE, fittedFrameHeight } from '../fittedHeight';
import { layoutActions } from './actions';
import { isFullscreen, toggleFullscreen } from './fullscreen';
import { ResizeHandle } from './resizeHandle';
import { StatusBar } from './statusBar';
import type { FrameContent, FrameHooks } from './types';

/**
 * The format-agnostic frame every viewer sits in: a body the viewer fills,
 * and a status bar (tabs / status / actions / height handle) below it.
 * Knows nothing about drawio, Visio, slides... — a viewer hands it a
 * `FrameContent` describing its pages and actions, and draws into `body`.
 */
export class ViewerFrame extends Component {
	readonly body: HTMLElement;
	private readonly bar: StatusBar;
	private savedHeight = '';
	/**
	 * What the element was like before the frame touched it. A file tab keeps one element for every file it shows and
	 * only empties it between files, so whatever the frame leaves on it (a height the user dragged, a fullscreen
	 * class) would start the next file in the same state. Restored when the frame is unloaded.
	 */
	private readonly original: { hadFrameClass: boolean; height: string; minHeight: string; reserve: string };
	/** Whether the frame follows its content's height. Set for a file tab, whose frame otherwise fills the whole tab. */
	private fitsContent = false;
	/** The user dragged the height handle, so the height is theirs from then on. */
	private userSized = false;

	constructor(
		private readonly container: HTMLElement,
		heightPx: number,
		private readonly hooks: FrameHooks,
	) {
		super();
		this.original = {
			hadFrameClass: container.classList.contains('rich-view-frame'),
			height: container.style.getPropertyValue('height'),
			minHeight: container.style.getPropertyValue('min-height'),
			reserve: container.style.getPropertyValue('--rich-view-bottom-reserve'),
		};
		container.addClass('rich-view-frame');
		// Drop the render-time height reservation main.ts set before the real layout existed.
		container.style.removeProperty('min-height');
		if (heightPx > 0) container.style.setProperty('height', `${heightPx}px`);

		this.body = container.createDiv('rich-view-body');
		this.bar = new StatusBar(container);
		this.addChild(this.bar);
		this.addChild(new ResizeHandle(this.bar.el, container, h => { this.userSized = true; hooks.onHeightChange(h); }, () => { hooks.onResizing?.(); }));
	}

	/**
	 * Makes the frame follow its content: it is only as tall as the content drawn plus the status bar, instead of
	 * filling its parent down to the window's bottom edge, where Obsidian's own status bar floats over it.
	 */
	followContent(): void {
		this.fitsContent = true;
		// From the first paint the frame stays clear of the corner Obsidian's status bar floats over; the stylesheet reads this.
		this.container.style.setProperty('--rich-view-bottom-reserve', `${BOTTOM_RESERVE}px`);
	}

	get followsContent(): boolean {
		return this.fitsContent && !this.userSized;
	}

	/**
	 * Called when the room the frame has changed (the tab was resized): the frame gets all of it back, so the viewer
	 * fits its content to the new size and then reports how tall that is. Only a frame following its content cares.
	 */
	private watchParent(): void {
		const parent = this.container.parentElement;
		if (!parent) return;
		let lastW = parent.clientWidth;
		let lastH = parent.clientHeight;
		const observer = new ResizeObserver(() => {
			const { clientWidth: w, clientHeight: h } = parent;
			if (w === lastW && h === lastH) return;
			lastW = w;
			lastH = h;
			if (!this.fitsContent || this.userSized) return;
			this.releaseHeight();
			window.requestAnimationFrame(() => { this.hooks.onBodyResize(); });
		});
		observer.observe(parent);
		this.register(() => { observer.disconnect(); });
	}

	/**
	 * Tells the frame how tall its content is at the size it was just fitted to. The frame shrinks to hold it, never
	 * past the room its parent has; a frame the user resized, or one that is not following its content, is left alone.
	 */
	setContentHeight(contentPx: number): void {
		if (!this.fitsContent || this.userSized || isFullscreen(this.container)) return;
		const parent = this.container.parentElement;
		if (!parent) return;
		const styles = this.container.win.getComputedStyle(parent);
		const available = parent.clientHeight - parseFloat(styles.paddingTop || '0') - parseFloat(styles.paddingBottom || '0');
		const height = fittedFrameHeight({ available, content: contentPx, bar: this.bar.el.offsetHeight, reserve: BOTTOM_RESERVE });
		this.container.style.setProperty('height', `${height}px`);
	}

	/** Gives the frame back to its stylesheet (filling its parent), e.g. before measuring how much room there is. */
	releaseHeight(): void {
		if (this.fitsContent && !this.userSized) this.container.style.removeProperty('height');
	}

	onunload(): void {
		const el = this.container;
		const restore = (name: string, value: string) => { if (value) el.style.setProperty(name, value); else el.style.removeProperty(name); };
		if (!this.original.hadFrameClass) el.classList.remove('rich-view-frame');
		el.classList.remove('is-resizing', 'is-fullscreen');
		restore('height', this.original.height);
		restore('min-height', this.original.minHeight);
		restore('--rich-view-bottom-reserve', this.original.reserve);
		if (el.getAttribute('style') === '') el.removeAttribute('style');
	}

	onload(): void {
		this.watchParent();
		this.registerDomEvent(this.container, 'fullscreenchange', () => { this.onFullscreenChange(); });
	}

	setContent(content: FrameContent): void {
		this.bar.setPages(content.pages, content.currentPage, i => content.onSelectPage(i));
		this.bar.setActions(layoutActions(
			{ ...content.common, fullscreen: () => { this.toggleFullscreen(); } },
			content.specific,
		));
	}

	setCurrentPage(index: number): void {
		this.bar.setCurrentPage(index);
	}

	setStatus(text: string): void {
		this.bar.setStatus(text);
	}

	setActionActive(id: string, active: boolean): void {
		this.bar.setActionActive(id, active);
	}

	isActionTarget(id: string, node: Node | null): boolean {
		return this.bar.isActionTarget(id, node);
	}

	private toggleFullscreen(): void {
		toggleFullscreen(this.container).catch((err: unknown) => console.error('ViewerFrame fullscreen:', err));
	}

	/** An inline `height` would beat the fullscreen CSS, so park it while fullscreen and restore after. */
	private onFullscreenChange(): void {
		const entering = isFullscreen(this.container);
		this.container.toggleClass('is-fullscreen', entering);
		if (entering) {
			this.savedHeight = this.container.style.getPropertyValue('height');
			this.container.style.removeProperty('height');
		} else if (this.savedHeight) {
			this.container.style.setProperty('height', this.savedHeight);
		}
		window.requestAnimationFrame(() => { this.hooks.onBodyResize(); });
	}
}
