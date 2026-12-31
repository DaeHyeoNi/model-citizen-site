/**
 * 빌드 결과의 안쪽 링크, 그림, 앵커가 실제로 있는지 확인한다.
 *
 *   npm run links                  안쪽 링크
 *   npm run links -- --external    바깥 링크에도 직접 접속해 본다
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const pages = readdirSync(dist, { recursive: true }).filter((name) => name.endsWith('.html'));
const html = new Map(pages.map((name) => [name, readFileSync(join(dist, name), 'utf8')]));
const canonical = html.get('index.html').match(/rel="canonical" href="([^"]+)"/)[1];
const home = new URL(canonical);
const problems = [];
const external = new Map();
let count = 0;

const decode = (value) => value.replaceAll('&amp;', '&').replaceAll('&#38;', '&');
const ids = new Map([...html].map(([name, body]) => [name, new Set([...body.matchAll(/\sid="([^"]+)"/g)].map((m) => decode(m[1])))]));

for (const [name, body] of html) {
  const here = new URL(name.replace(/index\.html$/, ''), home);
  const targets = [
    ...[...body.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)].map((m) => m[1]),
    ...[...body.matchAll(/\ssrcset="([^"]+)"/g)].flatMap((m) => m[1].split(',').map((part) => part.trim().split(/\s+/)[0])),
    ...[...body.matchAll(/property="og:image" content="([^"]+)"/g)].map((m) => m[1]),
  ];
  for (const raw of new Set(targets.map(decode))) {
    if (/^(?:data|mailto|tel):/.test(raw)) continue;
    if (!raw) {
      problems.push(`${name}  빈 링크`);
      continue;
    }
    const url = new URL(raw, here);
    if (url.origin !== home.origin) {
      external.set(url.href, name);
      continue;
    }
    count++;
    if (!url.pathname.startsWith(home.pathname)) {
      problems.push(`${name}  사이트 경로 밖을 가리킴: ${raw}`);
      continue;
    }
    let file = decodeURIComponent(url.pathname.slice(home.pathname.length)) || 'index.html';
    if (file.endsWith('/')) file += 'index.html';
    const path = join(dist, file);
    if (!existsSync(path) || statSync(path).isDirectory()) problems.push(`${name}  없는 파일: ${raw}`);
    else if (url.hash && ids.has(relative(dist, path)) && !ids.get(relative(dist, path)).has(decodeURIComponent(url.hash.slice(1)))) {
      problems.push(`${name}  없는 앵커: ${raw}`);
    }
  }
}

if (process.argv.includes('--external')) {
  await Promise.all(
    [...external].map(async ([href, name]) => {
      const status = await fetch(href, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'Mozilla/5.0 link-check' } }).then((r) => r.status, (e) => e.name);
      console.log(`${status}  ${href}`);
      if (status === 404 || status === 410) problems.push(`${name}  바깥 링크가 없음: ${href}`);
    }),
  );
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`${pages.length}쪽의 안쪽 링크와 그림 ${count}개를 확인했습니다. 바깥 링크 ${external.size}개.`);
}
