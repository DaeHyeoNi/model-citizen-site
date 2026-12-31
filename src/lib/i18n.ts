import { site as config } from './site';
import { ui, type UiKey } from '../i18n/ui';

export const langs = ['ko', 'en'] as const;
export type Lang = (typeof langs)[number];
export const defaultLang: Lang = 'ko';
export const locales: Record<Lang, string> = { ko: 'ko_KR', en: 'en_US' };

const base = config.base.replace(/\/$/, '');

/** 언어와 하위 경로를 붙인 사이트 안쪽 주소. path는 '/news/'처럼 쓴다. */
export function href(lang: Lang, path = '/'): string {
  const prefix = lang === defaultLang ? '' : `/${lang}`;
  return `${base}${prefix}${path}`;
}

/** public 폴더 파일과 피드처럼 언어가 없는 주소. */
export const asset = (path: string): string => `${base}${path}`;
export const absolute = (path: string): string => new URL(path, config.url).href;

export function t(lang: Lang, key: UiKey): string {
  return ui[key][lang];
}

export function langPaths() {
  return langs.map((lang) => ({
    params: { lang: lang === defaultLang ? undefined : lang },
    props: { lang },
  }));
}

export function formatDate(date: Date, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === 'ko' ? 'ko-KR' : 'en-US', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(date);
}
