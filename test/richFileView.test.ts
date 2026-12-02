import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TFile, WorkspaceLeaf } from 'obsidian';
import { RichFileView } from '../src/richFileView';
import type { RichViewSettings } from '../src/settings';

const { platform, drawing, slides } = vi.hoisted(() => ({
	platform: { isDesktop: true, isWin: true },
	drawing: vi.fn(),
	slides: vi.fn(),
}));

vi.mock('obsidian', () => ({
	Platform: platform,
	FileView: class {
		app = {};
		contentEl = { empty: vi.fn(), addClass: vi.fn() };
		addChild() {}
	},
}));
vi.mock('../src/drawingViewer', () => ({
	DrawingViewer: class {
		constructor(...args: unknown[]) { drawing(...args); }
		load() {}
		whenReady() {}
	},
}));
vi.mock('../src/slideViewer', () => ({
	SlideViewer: class {
		constructor(...args: unknown[]) { slides(...args); }
		load() {}
		whenReady() {}
	},
}));

async function openTab(extension: string): Promise<string> {
	const path = `diagrams/Fig.1.${extension}`;
	const view = new RichFileView({} as WorkspaceLeaf, {} as RichViewSettings, '');
	await view.onLoadFile({ path, extension } as TFile);
	return path;
}

describe('opening an attachment in a Rich View tab', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		platform.isDesktop = true;
		platform.isWin = true;
	});

	it('enables Visio native rendering when a Windows desktop user opens a VSDX', async () => {
		const path = await openTab('VSDX');
		expect(drawing.mock.calls[0]?.[0].options).toMatchObject({ filename: path, pageIndex: 0, nativeVisio: true });
	});

	it.each([[true, false], [false, true]])('uses the built-in VSDX renderer on other platforms (%s, %s)', async (isDesktop, isWin) => {
		Object.assign(platform, { isDesktop, isWin });
		await openTab('vsdx');
		expect(drawing.mock.calls[0]?.[0].options.nativeVisio).toBe(false);
	});

	it('continues to route draw.io and PowerPoint through their regular viewers', async () => {
		await openTab('drawio');
		await openTab('pptx');
		expect(drawing.mock.calls[0]?.[0].options.nativeVisio).toBe(false);
		expect(slides).toHaveBeenCalledOnce();
	});
});
