/** 화면에 되풀이해 나오는 짧은 문구. 긴 글은 src/content에 둔다. */
export const ui = {
  siteTitle: { ko: '모범시민 / Model Citizen', en: '모범시민 / Model Citizen' },
  gameName: { ko: '모범시민', en: 'Model Citizen' },
  slogan: { ko: '솔선수범하십시오.', en: 'Lead by example.' },
  description: {
    ko: '분당을 배경으로 한 싱글플레이 오픈월드 습격 액션 게임.',
    en: 'A single-player open-world heist game set in Bundang, South Korea. Wave to the neighbors, rob the jeweler, make for the mountain.',
  },
  descriptionStatus: { ko: 'Windows PC용으로 개발 중입니다.', en: 'In development for Windows PC.' },
  skip: { ko: '본문으로 건너뛰기', en: 'Skip to content' },
  home: { ko: '모범시민 홈', en: 'Model Citizen home' },
  menuOpen: { ko: '메뉴', en: 'Menu' },
  menuClose: { ko: '닫기', en: 'Close' },
  mainMenu: { ko: '주 메뉴', en: 'Main menu' },

  'menu.devlog': { ko: '개발일지', en: 'Dev Diary' },
  'menu.about': { ko: '게임 소개', en: 'The Game' },
  'menu.world': { ko: '분당', en: 'The City' },
  'menu.media': { ko: '미디어', en: 'Media' },
  'menu.news': { ko: '소식', en: 'News' },
  'menu.press': { ko: '보도 자료', en: 'Press' },
  'menu.support': { ko: '고객 지원', en: 'Support' },

  'cta.devlog': { ko: '개발일지 읽기', en: 'Read the dev diary' },
  'cta.media': { ko: '스크린샷 보기', en: 'See the game' },
  'cta.trailer': { ko: '트레일러 보기', en: 'Watch the trailer' },
  'cta.wishlist': { ko: '찜하기', en: 'Wishlist now' },
  'cta.demo': { ko: '데모 받기', en: 'Play the demo' },
  'cta.buy': { ko: '구매하기', en: 'Buy now' },
  'cta.patch': { ko: '패치 노트', en: 'Patch notes' },

  inDevelopment: { ko: '개발 중', en: 'In development' },
  wipScreens: {
    ko: '개발 중인 게임 화면을 보정한 이미지로 실제 게임과 다를 수 있습니다. 홈 화면의 노면 글자와 하늘색은 홍보용으로 넣었습니다.',
    en: 'Game in development. Images are captured in-engine and retouched; the final game may differ. The road lettering and sky colors on the home page were added for promotion.',
  },

  'category.notice': { ko: '공지', en: 'Announcement' },
  'category.devlog': { ko: '개발일지', en: 'Dev Diary' },
  'category.feature': { ko: '기능 소개', en: 'Feature' },
  'category.behind': { ko: '비하인드', en: 'Behind the Scenes' },
  'category.update': { ko: '업데이트', en: 'Update' },
  'category.patch': { ko: '패치 노트', en: 'Patch Notes' },
  'category.event': { ko: '이벤트', en: 'Event' },
  backToNews: { ko: '전체 글', en: 'All posts' },
  updated: { ko: '수정', en: 'Updated' },

  compareBefore: { ko: '이전', en: 'Before' },
  compareAfter: { ko: '지금', en: 'Now' },
  compareDay: { ko: '낮', en: 'Day' },
  compareNight: { ko: '밤', en: 'Night' },
  compareHandle: { ko: '비교 화면 경계 이동', en: 'Move the divider between the two images' },

  galleryOpen: { ko: '크게 보기', en: 'View larger' },
  galleryPrev: { ko: '이전 화면', en: 'Previous image' },
  galleryNext: { ko: '다음 화면', en: 'Next image' },
  galleryClose: { ko: '닫기', en: 'Close' },

  'kind.gameplay': { ko: '플레이 화면', en: 'Gameplay' },
  'kind.engine': { ko: '인게임 캡처', en: 'In-engine capture' },
  'kind.concept': { ko: '콘셉트 이미지', en: 'Concept art' },

  footerFiction: {
    ko: '이 게임은 허구이며 등장하는 인물, 상호, 사건은 실제와 관련이 없습니다.',
    en: 'A work of fiction that borrows real place names. Any resemblance to actual people, businesses or events is coincidental.',
  },
  heroGenre: { ko: '분당을 배경으로 한 오픈월드 습격 액션', en: 'An open-world heist game in Bundang, South Korea' },
  pauseMotion: { ko: '움직임 멈추기', en: 'Pause motion' },
  videoPlay: { ko: '영상 재생', en: 'Play video' },
  videoPause: { ko: '영상 멈춤', en: 'Pause video' },
  timeAm: { ko: '오전', en: 'AM' },
  timePm: { ko: '오후', en: 'PM' },
  timeMidnight: { ko: '밤', en: 'AM' },
  tbd: { ko: '미정', en: 'To be announced' },
  credits: { ko: '출처 및 권리', en: 'Credits & rights' },
} as const satisfies Record<string, { ko: string; en: string }>;

export type UiKey = keyof typeof ui;
