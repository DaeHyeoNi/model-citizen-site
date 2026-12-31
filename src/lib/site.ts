import config from '../../site.config';
import { phases, type Phase, type SiteConfig } from './phase';

// 배포 전에 다른 단계나 주소로 미리 볼 때만 환경 변수를 쓴다. 평소 값은 site.config.ts에 둔다.
const phase = process.env.SITE_PHASE;
if (phase && !phases.includes(phase as Phase)) throw new Error(`알 수 없는 SITE_PHASE: ${phase}`);

export const site: SiteConfig = {
  ...config,
  phase: (phase as Phase) || config.phase,
  url: process.env.SITE_URL || config.url,
  base: process.env.SITE_BASE || config.base,
  indexable: process.env.SITE_INDEXABLE ? process.env.SITE_INDEXABLE === 'true' : config.indexable,
};
