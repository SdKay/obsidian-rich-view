import { getLanguage } from 'obsidian';
import { en, type Dictionary, type StringKey } from './en';
import { zh } from './zh';

/**
 * Language code (the part of Obsidian's UI locale before any "-") → dictionary.
 * To add a language: create `<code>.ts` exporting a `Dictionary`, register it here.
 * Keys a language omits fall back to English.
 */
const DICTIONARIES: Readonly<Record<string, Dictionary>> = { en, zh };

export type UiLanguage = 'auto' | 'zh' | 'en';
let preference: UiLanguage = 'auto';
const listeners = new Set<() => void>();

export function normalizeUiLanguage(value: unknown): UiLanguage {
	return value === 'zh' || value === 'en' ? value : 'auto';
}

export function setUiLanguage(value: UiLanguage): void {
	if (preference === value) return;
	preference = value;
	for (const listener of listeners) listener();
}

export function onUiLanguageChange(listener: () => void): () => void {
	listeners.add(listener);
	return () => { listeners.delete(listener); };
}

function baseLanguage(locale: string): string {
	return locale.split('-')[0]?.toLowerCase() ?? 'en';
}

export function t(key: StringKey, values?: Readonly<Record<string, string | number>>): string {
	const dictionary = DICTIONARIES[preference === 'auto' ? baseLanguage(getLanguage()) : preference];
	const message = dictionary?.[key] ?? en[key];
	return values ? message.replace(/\{(\w+)\}/g, (token: string, name: string) => String(values[name] ?? token)) : message;
}

export type { StringKey };
