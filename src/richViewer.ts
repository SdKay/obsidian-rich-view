import { App, Component, Notice, TFile } from 'obsidian';
import { blockHeight, formatCodeBlock } from './codeBlockText';
import { buildVisioClipboard } from './copyVisioObject';
import { writeClipboardFormat } from './nodeBridge';
import { isFullscreen } from './frame/fullscreen';
import { ViewerFrame } from './frame/viewerFrame';
import type { FrameHooks } from './frame/types';
import { renderStatusCard } from './statusCard';
import { switchFile } from './switchFile';
import { t } from './i18n';
import type { ViewOptions } from './viewParams';
import type { SearchRequest } from './searchRequest';
import { contentCache, contentEquals, isBinaryDiagramFormat, type FileContent } from './diagramFileContent';

/** Delay before reloading after the viewed file changes on disk, so a burst of saves reloads once. */
const RELOAD_DEBOUNCE_MS = 400;

/** What the plugin hands every viewer, whatever its file format. */
export interface ViewerContext {
	app: App;
	/** The element the viewer owns and draws into. */
	container: HTMLElement;
	options: ViewOptions;
	/** Vault-relative path of the note that contains this code block. */
	sourcePath: string;
	/** Rewrites this code block's param line. Null when the block can't be written back. */
	writeParams: ((newParams: string) => Promise<void>) | null;
}

/**
 * Lifecycle shared by every file-type viewer (the `Rich*` layer): resolve the
 * file, paint from the content cache without a blank flash, verify against
 * disk, and reload when the file changes. A subclass supplies the format
 * itself through three hooks and never touches file reading or debouncing.
 */
export abstract class RichViewer extends Component {
	protected readonly app: App;
	protected readonly container: HTMLElement;
	protected readonly options: ViewOptions;
	protected readonly sourcePath: string;
	protected readonly writeParams: ((newParams: string) => Promise<void>) | null;

	/**
	 * Set in onunload(). Fire-and-forget async chains (file reload debounce,
	 * downloads) can still be in flight when the component unloads — this
	 * flag lets them bail out instead of touching stale DOM or constructing
	 * objects that would never be destroyed.
	 */
	protected unloaded = false;
	private reloadTimer = 0;
	/** The frame the format built through `createFrame`, if it has one. */
	protected frame: ViewerFrame | null = null;
	private ready = false;
	private readonly readyListeners: (() => void)[] = [];

	constructor(ctx: ViewerContext) {
		super();
		this.app = ctx.app;
		this.container = ctx.container;
		this.options = ctx.options;
		this.sourcePath = ctx.sourcePath;
		this.writeParams = ctx.writeParams;
	}

	// ── Hooks a format implements ───────────────────────────────────────────

	/** Whether this file must be read as binary (ZIP/OOXML containers) rather than text. */
	protected isBinary(file: TFile): boolean {
		return isBinaryDiagramFormat(file);
	}

	/** (Re)build the whole view from freshly read file content. */
	protected abstract renderContent(content: FileContent): void;

	/**
	 * Try to apply changed content in place, keeping the user's view. Return
	 * true if handled; false falls back to a full `renderContent`.
	 */
	protected softReload(_content: FileContent): Promise<boolean> {
		return Promise.resolve(false);
	}

	/** Release everything the format created (renderers, child components). */
	protected abstract teardown(): void;

	/**
	 * Fit the content into the frame's body as it is now, at the zoom that makes the whole of it visible. Called when the
	 * frame's size changed, and once more after the frame has followed the content (see `followContent`). A format that
	 * keeps a pinned view has nothing to do here when it is pinned.
	 */
	protected abstract fitContent(): void;

	/**
	 * The height, in px of the body, that the content takes at the zoom `fitContent` chose, edge margin included; 0 when
	 * it has not been drawn yet. This is the only thing the frame needs to know about a format to follow its content.
	 */
	protected abstract fittedContentHeight(): number;

	/**
	 * Keep the content fitted to the body while its height is being dragged, at whatever cost the format can afford on
	 * every step. Letting go always ends in a real `fitContent`, so this only has to look right, not be exact. The
	 * default fits for real, which is free for formats where fitting is only a zoom value.
	 */
	protected previewFit(): void {
		this.fitContent();
	}

	/** Whether the view is auto-fitted (not pinned to a zoom the author chose), i.e. whether the frame may follow it. */
	protected abstract isAutoFitted(): boolean;

	/** Show a hit handed over by Rich Search. Formats that can mark or jump override this; the default ignores it. */
	showSearchRequest(_request: SearchRequest): void {}

	// ── Frame (the same for every format) ───────────────────────────────────

	/**
	 * Builds the frame every format sits in. A file tab has no code block with a height to honour, so its frame
	 * follows the content instead of filling the tab down to the window's bottom edge, where Obsidian's own status bar
	 * floats over it. A block in a note keeps the height its author set.
	 */
	protected createFrame(hooks: Pick<FrameHooks, 'onHeightChange'>): ViewerFrame {
		const frame = new ViewerFrame(this.container, this.options.height, {
			onHeightChange: hooks.onHeightChange,
			onBodyResize: () => { this.fitToFrame(); },
			onResizing: () => { this.schedulePreview(); },
		});
		this.frame = frame;
		if (!this.writeParams) frame.followContent();
		return frame;
	}

	/**
	 * Fits the content, lets the frame shrink to it, and fits again in the smaller body. The second fit only re-centres:
	 * the zoom does not change, since content is limited by the tighter of its width and height and the frame only gave
	 * up the room left over.
	 */
	protected fitToFrame(): void {
		if (!this.isAutoFitted()) return;
		this.fitContent();
		const frame = this.frame;
		if (!frame || !frame.followsContent) return;
		const height = this.fittedContentHeight();
		if (height <= 0) return;
		frame.setContentHeight(height);
		this.fitContent();
	}

	private previewFrame = 0;

	/** At most one preview per frame, however many pointer events came in. */
	private schedulePreview(): void {
		if (this.previewFrame || !this.isAutoFitted()) return;
		this.previewFrame = window.requestAnimationFrame(() => {
			this.previewFrame = 0;
			if (!this.unloaded) this.previewFit();
		});
	}

	/** Called by a format once its first draw is done; `onReady` fires then, and at once if that already happened. */
	protected markReady(): void {
		this.ready = true;
		this.readyListeners.splice(0).forEach(listener => { listener(); });
	}

	/** Runs `listener` when the viewer can accept a search request. A viewer that never becomes ready never calls it. */
	whenReady(listener: () => void): void {
		if (this.ready) listener();
		else this.readyListeners.push(listener);
	}

	// ── Lifecycle ───────────────────────────────────────────────────────────

	onload(): void {
		void this.initAndLoad();
	}

	onunload(): void {
		this.unloaded = true;
		if (this.previewFrame) window.cancelAnimationFrame(this.previewFrame);
		this.frame = null;
		window.clearTimeout(this.reloadTimer);
		this.teardown();
	}

	protected showError(message: string): void {
		renderStatusCard(this.container, { icon: 'triangle-alert', tone: 'error', title: t('cannotShowFile'), detail: message });
	}

	/** Open the file in the system's default app (e.g. draw.io desktop, PowerPoint). */
	protected openExternal(): void {
		// openWithDefaultApp is a runtime-only method not exposed in Obsidian's types.
		(this.app as unknown as { openWithDefaultApp(p: string): Promise<void> })
			.openWithDefaultApp(this.options.filename)
			.catch((err: unknown) => console.error('RichViewer open:', err));
	}

	/** The `height=` a copied block gets: as tall as the viewer is on screen now, so zoom and offset still fit. */
	protected heightForCopy(): number {
		return blockHeight({
			measured: this.container.getBoundingClientRect().height,
			fullscreen: isFullscreen(this.container),
			configured: this.options.height,
		});
	}

	/** Put one page of a Visio file on the clipboard as an embeddable object, as copying in Visio does. Desktop only. */
	protected copyAsVisioObject(vsdx: Uint8Array, pageIndex: number): void {
		const clip = buildVisioClipboard(vsdx, pageIndex);
		if (!clip) { new Notice(t('copyFailed')); return; }
		try {
			writeClipboardFormat(clip.format, clip.data);
			new Notice(t('copiedVisioObject'));
		} catch (err) {
			console.error('RichViewer copy Visio object:', err);
			new Notice(t('copyFailed'));
		}
	}

	/** Put a `rich-view` code block for `params` on the clipboard; works in a note and in a file tab alike. */
	protected copyAsCodeBlock(params: string): void {
		// The window this viewer is in, so a popout window writes to its own clipboard.
		this.container.win.navigator.clipboard.writeText(formatCodeBlock(params))
			.then(() => { new Notice(t('copiedCodeBlock')); })
			.catch((err: unknown) => {
				console.error('RichViewer copy:', err);
				new Notice(t('copyFailed'));
			});
	}

	protected resolveFile(filename: string): TFile | null {
		// main.ts already resolved this to a vault-absolute path; a direct lookup
		// avoids iterating all files (which is slow on large vaults).
		const f = this.app.vault.getAbstractFileByPath(filename);
		if (f instanceof TFile) return f;
		// Last-resort link resolution for a bare name.
		const linked = this.app.metadataCache.getFirstLinkpathDest(filename, '');
		return linked instanceof TFile ? linked : null;
	}

	private readContent(file: TFile): Promise<FileContent> {
		return this.isBinary(file) ? this.app.vault.readBinary(file) : this.app.vault.read(file);
	}

	private async initAndLoad(): Promise<void> {
		const file = this.resolveFile(this.options.filename);
		if (!file) {
			const writeParams = this.writeParams;
			renderStatusCard(this.container, {
				icon: 'file-x', tone: 'error',
				title: t('fileNotFound'), detail: this.options.filename, hint: t('fileNotFoundHint'),
				// A file tab has no block to rewrite, so nothing to choose a replacement for.
				action: writeParams ? { label: t('chooseAnotherFile'), run: () => { switchFile(this.app, this.options, writeParams); } } : undefined,
			});
			return;
		}

		const cached = contentCache.get(file.path);
		if (cached !== undefined) this.renderContent(cached);
		void this.verifyAndRender(file, cached);

		this.registerEvent(
			this.app.vault.on('modify', changed => {
				if (!(changed instanceof TFile) || changed.path !== file.path) return;
				window.clearTimeout(this.reloadTimer);
				this.reloadTimer = window.setTimeout(() => {
					this.reloadTimer = 0;
					void this.reloadFile(changed);
				}, RELOAD_DEBOUNCE_MS);
			}),
		);
	}

	/** Read the file fresh and render if its content differs from the cache. */
	private async verifyAndRender(file: TFile, cached: FileContent | undefined): Promise<void> {
		try {
			const content = await this.readContent(file);
			if (cached !== undefined && contentEquals(content, cached)) return;
			contentCache.set(file.path, content);
			this.renderContent(content);
		} catch (err) {
			console.error('RichViewer:', err);
		}
	}

	private async reloadFile(file: TFile): Promise<void> {
		try {
			const content = await this.readContent(file);
			const prev = contentCache.get(file.path);
			if (prev !== undefined && contentEquals(content, prev)) return;
			contentCache.set(file.path, content);
			if (this.unloaded) return;
			if (!(await this.softReload(content))) this.renderContent(content);
		} catch (err) {
			console.error('RichViewer reload:', err);
		}
	}
}
