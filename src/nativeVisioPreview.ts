import { Platform } from 'obsidian';

export interface NativeVisioPreview {
	url: string;
	width: number;
	height: number;
}

const dpi = 300;
const exportScript = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$app = $null
$doc = $null
try {
	$app = New-Object -ComObject Visio.InvisibleApp
	$app.EventsEnabled = 0
	$app.AlertResponse = 7
	# Read-only, no recent-file entry, hidden, macros disabled, no workspace.
	$doc = $app.Documents.OpenEx($env:RICH_VIEW_VISIO_INPUT, [int16]458)
	$page = $doc.Pages.ItemFromID([int]$env:RICH_VIEW_VISIO_PAGE)
	$settings = $app.Settings
	$mode = [int]0
	$x = [double]0
	$y = [double]0
	$units = [int]0
	$settings.GetRasterExportResolution([ref]$mode, [ref]$x, [ref]$y, [ref]$units)
	$sizeMode = [int]0
	$width = [double]0
	$height = [double]0
	$sizeUnits = [int]0
	$settings.GetRasterExportSize([ref]$sizeMode, [ref]$width, [ref]$height, [ref]$sizeUnits)
	try {
		$settings.SetRasterExportResolution(3, ${dpi}, ${dpi}, 0)
		$settings.SetRasterExportSize(2, 0, 0, 0)
		$page.Export($env:RICH_VIEW_VISIO_OUTPUT)
	} finally {
		try { $settings.SetRasterExportSize($sizeMode, $width, $height, $sizeUnits) }
		finally { $settings.SetRasterExportResolution($mode, $x, $y, $units) }
	}
} finally {
	try { if ($null -ne $doc) { $doc.Close() } }
	finally { if ($null -ne $app) { $app.Quit() } }
}
`;

// Limit concurrent access to Visio's export preferences. Cache by file contents
// plus page ID so vault changes invalidate the preview and embeds share work.
const previews = new Map<string, Promise<NativeVisioPreview>>();
let queue: Promise<unknown> = Promise.resolve();

export async function nativeVisioPreview(bytes: Uint8Array, pageId: string): Promise<NativeVisioPreview> {
	if (!Platform.isDesktop || !Platform.isWin) throw new Error('Native Visio preview requires Windows desktop.');
	if (!/^\d+$/.test(pageId)) throw new Error('Invalid Visio page ID.');
	const { createHash } = require('crypto') as typeof import('node:crypto');
	const key = createHash('sha256').update(bytes).digest('hex') + ':' + pageId;
	const existing = previews.get(key);
	if (existing) {
		previews.delete(key);
		previews.set(key, existing);
		return existing;
	}
	const result = queue.then(() => exportPage(bytes, pageId));
	queue = result.catch(() => {});
	previews.set(key, result);
	if (previews.size > 12) {
		const oldest = previews.keys().next();
		if (!oldest.done) previews.delete(oldest.value);
	}
	void result.catch(() => {
		if (previews.get(key) === result) previews.delete(key);
	});
	return result;
}

async function exportPage(bytes: Uint8Array, pageId: string): Promise<NativeVisioPreview> {
	const { execFile } = require('child_process') as typeof import('node:child_process');
	const { mkdtemp, writeFile, readFile, unlink, rmdir } = require('fs/promises') as typeof import('node:fs/promises');
	const { tmpdir } = require('os') as typeof import('node:os');
	const { join } = require('path') as typeof import('node:path');
	const { promisify } = require('util') as typeof import('node:util');
	const directory = await mkdtemp(join(tmpdir(), 'rich-view-visio-'));
	const input = join(directory, 'drawing.vsdx');
	const output = join(directory, 'preview.png');
	try {
		await writeFile(input, bytes);
		await promisify(execFile)('powershell.exe', [
			'-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand',
			Buffer.from(exportScript, 'utf16le').toString('base64'),
		], {
			env: { ...process.env, RICH_VIEW_VISIO_INPUT: input, RICH_VIEW_VISIO_OUTPUT: output, RICH_VIEW_VISIO_PAGE: pageId },
			windowsHide: true, timeout: 45_000,
		});
		const png = await readFile(output);
		if (png.length < 24 || png.readBigUInt64BE() !== 0x89504e470d0a1a0an || png.toString('ascii', 12, 16) !== 'IHDR') {
			throw new Error('Visio did not return a valid PNG.');
		}
		const width = png.readUInt32BE(16) * 96 / dpi;
		const height = png.readUInt32BE(20) * 96 / dpi;
		if (!width || !height) throw new Error('Visio returned an empty page.');
		return { url: 'data:image/png;base64,' + png.toString('base64'), width, height };
	} finally {
		await Promise.allSettled([unlink(input), unlink(output)]);
		await rmdir(directory).catch(() => {});
	}
}
