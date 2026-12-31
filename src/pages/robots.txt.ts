import { absolute, asset } from '../lib/i18n';
import { site } from '../lib/site';

// 하위 경로에 올리면 검색엔진은 이 파일을 읽지 않는다. 색인 여부는 각 페이지의 robots 메타로도 알린다.
export const GET = () =>
  new Response(
    site.indexable
      ? `User-agent: *\nAllow: /\n\nSitemap: ${absolute(asset('/sitemap-index.xml'))}\n`
      : 'User-agent: *\nDisallow: /\n',
  );
