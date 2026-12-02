import { beforeEach, describe, expect, it } from 'vitest';
import { setLanguage } from 'obsidian';
import { normalizeUiLanguage, onUiLanguageChange, setUiLanguage, t } from '../src/i18n';
import { en } from '../src/i18n/en';
import { zh } from '../src/i18n/zh';

describe('t', () => {
	beforeEach(() => { setLanguage('en'); setUiLanguage('auto'); });

	it('can override Obsidian in both directions and return to following it', () => {
		setUiLanguage('zh');
		expect(t('nativeVisio')).toBe(zh.nativeVisio);
		setLanguage('zh');
		setUiLanguage('en');
		expect(t('nativeVisio')).toBe(en.nativeVisio);
		setUiLanguage('auto');
		expect(t('nativeVisio')).toBe(zh.nativeVisio);
	});

	it('notifies open views only when the preference changes', () => {
		const calls: string[] = [];
		const stop = onUiLanguageChange(() => { calls.push(t('uiLanguage')); });
		setUiLanguage('zh');
		setUiLanguage('zh');
		stop();
		setUiLanguage('en');
		expect(calls).toEqual([zh.uiLanguage]);
	});

	it('uses the default for invalid or absent saved preferences', () => {
		expect(normalizeUiLanguage(undefined)).toBe('auto');
		expect(normalizeUiLanguage('invalid')).toBe('auto');
		expect(normalizeUiLanguage('zh')).toBe('zh');
	});

	it('keeps both dictionaries complete with matching placeholders', () => {
		for (const key of Object.keys(en) as (keyof typeof en)[]) {
			expect(zh[key], key).toBeTruthy();
			expect(zh[key]?.match(/\{\w+\}/g)?.sort()).toEqual(en[key].match(/\{\w+\}/g)?.sort());
		}
		expect(t('libraryDownloadProgress', { done: 2, total: 3 })).toContain('2/3');
	});

	it('returns the English string for en', () => {
		expect(t('fullscreen')).toBe(en.fullscreen);
	});

	it('returns the Chinese string for zh and regional variants like zh-TW', () => {
		setLanguage('zh');
		expect(t('fullscreen')).toBe(zh.fullscreen);
		setLanguage('zh-TW');
		expect(t('fullscreen')).toBe(zh.fullscreen);
	});

	it('falls back to English for a language with no dictionary', () => {
		setLanguage('fr');
		expect(t('fullscreen')).toBe(en.fullscreen);
	});

	it('Chinese has a text for every message a block or banner shows instead of a diagram', () => {
		const keys = ['fileNotFound', 'fileNotFoundHint', 'chooseAnotherFile', 'chooseFile', 'chooseFileHint', 'noFileInBlock',
			'noFileInBlockHint', 'cannotShowFile', 'importFile', 'libsMissing', 'libsMissingHint', 'libsDownload', 'libsSettings',
			'libsDownloading', 'libsRendering', 'close'] as const;
		for (const key of keys) {
			expect(en[key], key).toBeTruthy();
			expect(zh[key], key).toBeTruthy();
		}
		expect(en.libsMissing).toContain('{names}');
		expect(zh.libsMissing).toContain('{names}');
	});

	it('every non-English dictionary only uses keys English defines', () => {
		for (const key of Object.keys(zh)) expect(Object.keys(en)).toContain(key);
	});
});
