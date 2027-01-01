import type { Lang } from './i18n';

export const phases = ['development', 'prelaunch', 'launched', 'live'] as const;
export type Phase = (typeof phases)[number];
/** 출시 전에는 모든 글을 개발일지 한 곳에 모으고, 출시 뒤에 소식과 분류별 목록으로 나눈다. */
export const isReleased = (phase: Phase): boolean => phase === 'launched' || phase === 'live';

export const storeNames = { steam: 'Steam', epic: 'Epic Games Store', stove: 'STOVE' } as const;
export const channelNames = {
  youtube: 'YouTube',
  discord: 'Discord',
  x: 'X',
  instagram: 'Instagram',
  chzzk: '치지직',
} as const;
export type Store = keyof typeof storeNames;
export type Channel = keyof typeof channelNames;

export interface SiteConfig {
  phase: Phase;
  url: string;
  base: string;
  indexable: boolean;
  /** 개발 주체의 표기. 정하기 전에는 null로 두고 화면에 내지 않는다. */
  developer: Record<Lang, string> | null;
  release: {
    date: Record<Lang, string> | null;
    platforms: string[];
    demoUrl: string | null;
    ageRating: string | null;
  };
  /** 유튜브 영상 id와 표지 화면. 트레일러 파일은 저장소에 두지 않는다. */
  trailer: { youtube: string; poster: string; title: Record<Lang, string> } | null;
  stores: Partial<Record<Store, string>>;
  channels: Partial<Record<Channel, string>>;
  support: { url: string | null; pressEmail: string | null };
}

export type MenuId = 'devlog' | 'about' | 'world' | 'media' | 'news' | 'press' | 'support';
export type CtaId = 'devlog' | 'media' | 'trailer' | 'wishlist' | 'demo' | 'buy' | 'patch';
export interface Cta {
  id: CtaId;
  /** 외부 주소. 없으면 사이트 안쪽 경로를 쓴다. */
  href?: string;
  /** 스토어가 둘 이상일 때 단추에 적을 이름 */
  store?: string;
}

/** 콘텐츠가 실제로 있는지 알려 준다. 없는 것은 단계와 상관없이 노출하지 않는다. */
export interface Available {
  trailer: boolean;
  patchNotes: boolean;
}

export interface PhaseView {
  menu: MenuId[];
  cta: Cta[];
  /** 홈에서 개발일지를 앞세울지, 출시 소식과 패치 노트를 앞세울지 정한다. */
  newsLead: 'devlog' | 'latest';
  /** 출시 준비 단계부터 보인다. 그 전에는 적어 두어도 나오지 않는다. */
  releaseDate: Record<Lang, string> | null;
  /** 화면에 '개발 중인 화면'이라는 표시를 붙인다. */
  workInProgress: boolean;
}

/** 출시 단계와 실제로 있는 자료만으로 메뉴, CTA, 노출 영역을 정한다. */
export function resolvePhase(config: SiteConfig, available: Available): PhaseView {
  const { phase, stores, release, support } = config;
  const released = isReleased(phase);
  const open = phase === 'development' ? [] : Object.entries(stores);
  const shops = open.map(([id, href]): Cta => ({
    id: released ? 'buy' : 'wishlist',
    href,
    ...(open.length > 1 && { store: storeNames[id as Store] }),
  }));
  const others: (Cta | false)[] = [
    phase === 'live' && available.patchNotes && { id: 'patch' },
    available.trailer && { id: 'trailer' },
    phase !== 'development' && release.demoUrl !== null && { id: 'demo', href: release.demoUrl },
    !released && { id: 'devlog' },
    { id: 'media' },
  ];
  const menu: MenuId[] = released
    ? ['about', 'world', 'media', 'news', 'devlog', 'press']
    : ['devlog', 'about', 'world', 'media', 'press'];
  if (released && support.url) menu.push('support');
  return {
    menu,
    cta: [...shops, ...others.filter((item) => item !== false).slice(0, shops.length ? 1 + Number(available.trailer) : 2)],
    newsLead: released ? 'latest' : 'devlog',
    releaseDate: phase === 'development' ? null : release.date,
    workInProgress: !released,
  };
}
