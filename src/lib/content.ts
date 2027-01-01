import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { t, type Lang } from './i18n';
import { resolvePhase } from './phase';
import { site } from './site';

export type Article = CollectionEntry<'news'>;
export type Media = CollectionEntry<'media'>;
export type Category = Article['data']['category'];

export const slugOf = (article: Article): string => article.id.split('/')[1]!;
export const langOf = (article: Article): Lang => article.id.split('/')[0] as Lang;

/** 새 글이 먼저 온다. 같은 날 올린 글은 개발일지 번호가 큰 쪽이 먼저다. */
export async function articles(lang: Lang): Promise<Article[]> {
  const all = await getCollection('news', (entry) => langOf(entry) === lang && (import.meta.env.DEV || !entry.data.draft));
  return all.sort(
    (a, b) =>
      b.data.published.valueOf() - a.data.published.valueOf() || (b.data.number ?? 0) - (a.data.number ?? 0),
  );
}

export async function media(id: string): Promise<Media> {
  const entry = await getEntry('media', id);
  if (!entry) throw new Error(`화면 자료가 없습니다: ${id}`);
  return entry;
}

export async function timelapse(id: string): Promise<CollectionEntry<'timelapses'>> {
  const entry = await getEntry('timelapses', id);
  if (!entry) throw new Error(`영상 자료가 없습니다: ${id}`);
  return entry;
}

const inOrder = (a: Media, b: Media): number => (a.data.gallery ?? 99) - (b.data.gallery ?? 99);

export const gallery = async (): Promise<Media[]> =>
  (await getCollection('media', (entry) => entry.data.gallery !== undefined)).sort(inOrder);

export const pressShots = async (): Promise<Media[]> =>
  (await getCollection('media', (entry) => entry.data.press)).sort(inOrder);

export const byOrder = <T extends { data: { order: number } }>(a: T, b: T): number => a.data.order - b.data.order;

/** 단계와 실제로 있는 콘텐츠로 정한 메뉴, CTA, 노출 영역 */
export async function phaseView(lang: Lang) {
  const patches = (await articles(lang)).filter((article) => article.data.category === 'patch');
  return resolvePhase(site, { trailer: site.trailer !== null, patchNotes: patches.length > 0 });
}

/** 검색 결과와 공유 카드에 쓰는 소개. 출시 전에만 개발 중이라고 덧붙인다. */
export async function siteDescription(lang: Lang): Promise<string> {
  const { workInProgress } = await phaseView(lang);
  return workInProgress ? `${t(lang, 'description')} ${t(lang, 'descriptionStatus')}` : t(lang, 'description');
}

/** 글이 한 편이라도 있는 분류만 메뉴에 낸다. */
export const categoriesOf = (items: Article[]): Category[] =>
  (['devlog', 'notice', 'feature', 'behind', 'update', 'patch', 'event'] as const).filter((category) =>
    items.some((item) => item.data.category === category),
  );
