import { App, normalizePath, PluginSettingTab, Setting } from 'obsidian';
import type { SettingDefinitionItem } from 'obsidian';
import type RichViewPlugin from './main';
import { normalizeUiLanguage, setUiLanguage, t, type StringKey, type UiLanguage } from './i18n';
import { OFFICIAL_LIBS, stencilManager } from './stencilManager';

export type ZoomModifier = 'none' | 'ctrl';
export type PanModifier = 'none' | 'ctrl';

export interface RichViewSettings {
	uiLanguage: UiLanguage;
	/** Whether wheel-zoom requires holding Ctrl/Cmd (avoids zooming while scrolling the note). */
	zoomModifier: ZoomModifier;
	/** 'none': drag=pan, Ctrl+click=follow link.  'ctrl': Ctrl+drag=pan, click=follow link. */
	panModifier: PanModifier;
	/** Vault-relative path to a folder containing custom stencil .xml files. */
	customStencilDir: string;
	/** Open these file types in Rich View's own tab view. Off leaves the extension to another plugin. */
	openInRichView: Record<'drawio' | 'vsdx' | 'pptx', boolean>;
}

export const DEFAULT_SETTINGS: RichViewSettings = {
	uiLanguage: 'auto',
	zoomModifier: 'none',
	panModifier: 'none',
	customStencilDir: '',
	openInRichView: { drawio: true, vsdx: true, pptx: true },
};

function languageOptions(): Record<UiLanguage, string> {
	return { auto: t('followObsidian'), zh: '简体中文', en: 'English' };
}

function zoomOptions(): Record<ZoomModifier, string> {
	return { none: t('scrollWheel'), ctrl: t('ctrlScroll') };
}

function panOptions(): Record<PanModifier, string> {
	return { none: t('dragToPan'), ctrl: t('clickToFollow') };
}

type FileFormat = keyof RichViewSettings['openInRichView'];

const FILE_FORMATS: { ext: FileFormat; label: StringKey; desc: StringKey }[] = [
	{ ext: 'drawio', label: 'drawioFiles', desc: 'drawioFilesDesc' },
	{ ext: 'vsdx', label: 'visioFiles', desc: 'visioFilesDesc' },
	{ ext: 'pptx', label: 'powerPointFiles', desc: 'powerPointFilesDesc' },
];

function formatOfKey(key: string): FileFormat | null {
	const ext = key.startsWith('openInRichView.') ? key.slice('openInRichView.'.length) : '';
	return FILE_FORMATS.find(f => f.ext === ext)?.ext ?? null;
}

export class RichViewSettingTab extends PluginSettingTab {
	private readonly plugin: RichViewPlugin;

	constructor(app: App, plugin: RichViewPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/**
	 * Declarative settings (Obsidian 1.13+) — surfaces every control in the
	 * app's settings search. `display()` below is kept purely as the
	 * fallback this plugin's minAppVersion (1.8.7) still needs: hosts older
	 * than 1.13.0 have no `getSettingDefinitions` and call `display()`
	 * directly instead.
	 */
	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: t('uiLanguage'),
				desc: t('uiLanguageDesc'),
				render: setting => { this.renderLanguageSetting(setting, () => this.update()); },
			},
			{
				name: t('zoomModifier'),
				desc: t('zoomModifierDesc'),
				control: {
					type: 'dropdown',
					key: 'zoomModifier',
					options: zoomOptions(),
					defaultValue: DEFAULT_SETTINGS.zoomModifier,
				},
			},
			{
				name: t('clickBehavior'),
				desc:
					t('clickBehaviorDesc'),
				control: {
					type: 'dropdown',
					key: 'panModifier',
					options: panOptions(),
					defaultValue: DEFAULT_SETTINGS.panModifier,
				},
			},
			{
				type: 'group',
				heading: t('fileTabs'),
				items: [
					...FILE_FORMATS.map(format => ({
						name: t(format.label),
						desc: t(format.desc),
						control: { type: 'toggle' as const, key: `openInRichView.${format.ext}`, defaultValue: true },
					})),
					{
						name: t('fileTabStatus'),
						desc: t('reloadForFileTabs'),
						render: (setting: Setting) => { this.renderRegistrationNotice(setting.descEl); },
					},
				],
			},
			{
				type: 'group',
				heading: t('shapeLibraries'),
				items: [
					{
						name: t('customLibraryFolder'),
						desc:
							t('customLibraryFolderDesc'),
						control: {
							type: 'text',
							key: 'customStencilDir',
							placeholder: 'Drawio-stencils',
							defaultValue: DEFAULT_SETTINGS.customStencilDir,
						},
					},
					{
						// Renders as a full-width custom block (header buttons + a per-library
						// checkbox list), not a name/desc/control row — settingEl is cleared
						// and rebuilt in renderShapeLibrariesInto. name/desc here only feed
						// the settings-search index.
						name: t('officialLibraries'),
						desc: t('officialLibrariesDesc'),
						render: setting => {
							setting.settingEl.empty();
							setting.settingEl.addClass('drawio-libs-setting-block');
							this.renderShapeLibrariesInto(setting.settingEl);
						},
					},
				],
			},
		];
	}

	getControlValue(key: string): unknown {
		const format = formatOfKey(key);
		if (format) return this.plugin.settings.openInRichView[format];
		return (this.plugin.settings as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const format = formatOfKey(key);
		if (format) this.plugin.settings.openInRichView[format] = value === true;
		else (this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
		await this.plugin.saveSettings();
	}

	private renderLanguageSetting(setting: Setting, refreshTab: () => void): void {
		setting.setName(t('uiLanguage')).setDesc(t('uiLanguageDesc'));
		setting.addDropdown(dropdown => {
			dropdown.addOptions(languageOptions()).setValue(this.plugin.settings.uiLanguage).onChange(async value => {
				const language = normalizeUiLanguage(value);
				this.plugin.settings.uiLanguage = language;
				setUiLanguage(language);
				// Obsidian can retain the active setting row while rebuilding the
				// rest of the tab. Update that row before refreshing definitions.
				setting.setName(t('uiLanguage')).setDesc(t('uiLanguageDesc'));
				dropdown.selectEl.options[0]!.text = t('followObsidian');
				await this.plugin.saveSettings();
				refreshTab();
			});
		});
	}

	/** @deprecated Fallback for Obsidian < 1.13.0 — see getSettingDefinitions(). */
	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		this.renderLanguageSetting(new Setting(containerEl), () => this.display());

		new Setting(containerEl)
			.setName(t('zoomModifier'))
			.setDesc(
				t('zoomModifierDesc'),
			)
			.addDropdown(dd => {
				for (const [value, label] of Object.entries(zoomOptions())) dd.addOption(value, label);
				dd.setValue(this.plugin.settings.zoomModifier).onChange(async value => {
					this.plugin.settings.zoomModifier = value as ZoomModifier;
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName(t('clickBehavior'))
			.setDesc(
				t('clickBehaviorDesc'),
			)
			.addDropdown(dd => {
				for (const [value, label] of Object.entries(panOptions())) dd.addOption(value, label);
				dd.setValue(this.plugin.settings.panModifier).onChange(async value => {
					this.plugin.settings.panModifier = value as PanModifier;
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl).setName(t('fileTabs')).setHeading();
		for (const format of FILE_FORMATS) {
			new Setting(containerEl)
				.setName(t(format.label))
				.setDesc(t(format.desc))
				.addToggle(toggle => toggle
					.setValue(this.plugin.settings.openInRichView[format.ext])
					.onChange(async value => {
						this.plugin.settings.openInRichView[format.ext] = value;
						await this.plugin.saveSettings();
					}));
		}
		const status = new Setting(containerEl).setName(t('fileTabStatus')).setDesc(t('reloadForFileTabs'));
		this.renderRegistrationNotice(status.descEl);

		new Setting(containerEl).setName(t('shapeLibraries')).setHeading();

		new Setting(containerEl)
			.setName(t('customLibraryFolder'))
			.setDesc(
				t('customLibraryFolderDesc'),
			)
			.addText(text =>
				text
					.setPlaceholder('Drawio-stencils')
					.setValue(this.plugin.settings.customStencilDir)
					.onChange(async value => {
						this.plugin.settings.customStencilDir = value.trim();
						await this.plugin.saveSettings();
					}),
			);

		this.renderShapeLibrariesInto(containerEl);
	}

	/** One line per extension Obsidian refused, so a draw.io plugin already owning `.drawio` is explained rather than silent. */
	private renderRegistrationNotice(el: HTMLElement): void {
		const refusals = this.plugin.viewRegistry.refusals();
		if (refusals.length === 0) return;
		for (const { ext, reason } of refusals) {
			el.createDiv({ cls: 'rich-view-setting-warning', text: t('fileRegistrationRefused', { extension: ext, reason }) });
		}
	}

	/** Builds the header buttons + per-library checkbox list + "Delete all" row into `root`. Shared by the declarative render() entry and the display() fallback. */
	private renderShapeLibrariesInto(root: HTMLElement): void {
		const stencilsDir = normalizePath(
			`${this.plugin.app.vault.configDir}/plugins/${this.plugin.manifest.id}/stencils`,
		);
		const adapter = this.plugin.app.vault.adapter;

		const libsHeader = root.createDiv({ cls: 'drawio-libs-header' });
		libsHeader.createSpan({ text: t('officialLibraries') });
		const headerControls = libsHeader.createDiv({ cls: 'drawio-libs-controls' });

		const selectAllBtn   = headerControls.createEl('button', { text: t('selectAll') });
		const deselectAllBtn = headerControls.createEl('button', { text: t('deselectAll') });
		const autoDetectBtn  = headerControls.createEl('button', { text: t('autoDetectLibraries') });
		const downloadBtn    = headerControls.createEl('button', { text: t('downloadSelected') });

		const checkboxMap = new Map<string, HTMLInputElement>();

		const refreshBadges = async () => {
			const localLibs = await stencilManager.getLocalLibs(adapter, stencilsDir);
			checkboxMap.forEach((_, file) => {
				const row = root.querySelector(`.drawio-lib-row[data-file="${file}"]`);
				const badge = row?.querySelector('.drawio-lib-badge');
				if (!badge) return;
				const isLocal = localLibs.includes(file);
				badge.setText(isLocal ? t('libraryDownloaded') : t('libraryNotDownloaded'));
				badge.toggleClass('is-downloaded', isLocal);
			});
		};

		const listEl = root.createDiv({ cls: 'drawio-libs-list' });
		let currentCategory = '';
		for (const entry of OFFICIAL_LIBS) {
			if (entry.category !== currentCategory) {
				currentCategory = entry.category;
				listEl.createDiv({ cls: 'drawio-libs-category', text: entry.category });
			}
			const row = listEl.createDiv({ cls: 'drawio-lib-row', attr: { 'data-file': entry.file } });
			const checkbox = row.createEl('input', { attr: { type: 'checkbox' } });
			checkboxMap.set(entry.file, checkbox);
			row.createSpan({ cls: 'drawio-lib-name', text: entry.name });
			row.createSpan({ cls: 'drawio-lib-file', text: `(${entry.file}.xml)` });
			row.createSpan({ cls: 'drawio-lib-badge', text: t('libraryNotDownloaded') });
		}

		void refreshBadges();

		selectAllBtn.addEventListener('click',   () => checkboxMap.forEach(cb => { cb.checked = true; }));
		deselectAllBtn.addEventListener('click', () => checkboxMap.forEach(cb => { cb.checked = false; }));

		autoDetectBtn.addEventListener('click', () => {
			void (async () => {
				autoDetectBtn.setText(t('detectingLibraries'));
				autoDetectBtn.disabled = true;
				try {
					const detected = await stencilManager.detectFromVault(this.plugin.app.vault);
					checkboxMap.forEach((cb, file) => { if (detected.includes(file)) cb.checked = true; });
				} finally {
					autoDetectBtn.setText(t('autoDetectLibraries'));
					autoDetectBtn.disabled = false;
				}
			})();
		});

		downloadBtn.addEventListener('click', () => {
			void (async () => {
				const selected = [...checkboxMap.entries()].filter(([, cb]) => cb.checked).map(([f]) => f);
				if (selected.length === 0) return;
				downloadBtn.disabled = true;
				let done = 0;
				for (const file of selected) {
					try {
						await stencilManager.downloadLib(file, adapter, stencilsDir);
					} catch (err) {
						console.error(`drawio: failed to download ${file}.xml`, err);
					}
					done++;
					downloadBtn.setText(t('libraryDownloadProgress', { done, total: selected.length }));
				}
				downloadBtn.setText(t('downloadSelected'));
				downloadBtn.disabled = false;
				await refreshBadges();
			})();
		});

		new Setting(root)
			.setName(t('deleteDownloadedLibraries'))
			.setDesc(t('deleteDownloadedLibrariesDesc'))
			.addButton(btn =>
				btn
					.setButtonText(t('deleteAll'))
					.onClick(async () => {
						const libs = await stencilManager.getLocalLibs(adapter, stencilsDir);
						for (const lib of libs) {
							await adapter.remove(normalizePath(`${stencilsDir}/${lib}.xml`));
						}
						await refreshBadges();
					}),
			);
	}
}
