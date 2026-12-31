import type { SiteConfig } from './src/lib/phase';

/**
 * 사이트 운영 설정. 출시 단계, 주소, 채널과 스토어는 이 파일에서만 바꾼다.
 * 값이 비어 있는 채널과 스토어는 화면에 나타나지 않는다.
 */
const config: SiteConfig = {
  // development: 개발 초기 · prelaunch: 출시 준비 · launched: 정식 출시 · live: 출시 이후 운영
  phase: 'development',

  // 사이트 주소. 도메인 없이 GitHub Pages 기본 주소를 쓰면 base에 저장소 이름을 적는다.
  url: 'https://model-citizen.daehyeoni.dev',
  base: '/',

  // false로 두면 검색엔진 색인을 막는다.
  indexable: true,

  // 정해지면 { ko: '…', en: '…' }로 적는다.
  developer: null,

  release: {
    // 정해지면 { ko: '2027년 가을', en: 'Fall 2027' }처럼 적는다.
    date: null,
    platforms: ['Windows PC'],
    demoUrl: null,
    ageRating: null,
  },

  // 트레일러는 YouTube에 올리고 id만 적는다. 표지는 src/content/media의 화면 id를 쓴다.
  // { youtube: 'xxxxxxxxxxx', poster: 'night-crossing', title: { ko: '첫 트레일러', en: 'First trailer' } }
  trailer: null,

  stores: {
    // steam: 'https://store.steampowered.com/app/…',
  },

  channels: {
    // youtube: '…', discord: '…', x: '…',
  },

  support: {
    url: null,
    pressEmail: null,
  },
};

export default config;
