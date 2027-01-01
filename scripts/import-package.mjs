/**
 * 비공개 환경에서 검토와 승인을 마친 발행 묶음을 사이트로 가져온다.
 *
 *   npm run import -- <묶음 폴더>            검사만 한다
 *   npm run import -- <묶음 폴더> --write     통과하면 사이트에 쓴다
 *   npm run import -- <묶음 폴더> --write --replace   같은 이름의 자료를 바꾼다
 *
 * 묶음의 형식은 AGENTS.md의 '발행 묶음'에 적었다.
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from 'astro/markdown';
import { mdxToMdast } from 'satteri';
import sharp from 'sharp';
import { checkBytes, findLeaks, loadOptions, safeName, walk } from './leak-check.mjs';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const checks = ['hud', 'trademarks', 'spoilers', 'rights'];
const kinds = ['gameplay', 'engine', 'concept'];
const both = (value) => ['ko', 'en'].every((lang) => typeof value?.[lang] === 'string' && value[lang].trim());

const components = ['Shot', 'Compare', 'Timelapse', 'Diagram', 'Note'];

/** 글 한 덩이의 문제. 실행되는 코드와 바깥 자료는 빌드나 방문자에게 영향을 주므로 막는다. */
function postRule({ type, name, attributes = [], url }) {
  if (type === 'mdxjsEsm') return 'import나 export';
  if (type === 'mdxFlowExpression' || type === 'mdxTextExpression') return '중괄호 안의 실행 코드';
  if (type === 'image' || type === 'imageReference') return '<Shot>으로 넣지 않은 이미지';
  if ((type === 'link' || type === 'definition') && !/^(?:https?:\/\/|mailto:|[#/.])/i.test(url)) return '허용하지 않는 링크';
  if (type.startsWith('mdxJsx')) {
    if (!components.includes(name)) return `${components.join(', ')} 밖의 태그`;
    // set:html이나 client:load 같은 지시어도 막는다.
    if (attributes.some((it) => it.type !== 'mdxJsxAttribute' || !/^[a-z]+$/i.test(it.name) || typeof it.value !== 'string')) return '글자가 아닌 속성';
  }
}

/** 빌드와 같은 해석기로 글을 읽어 실행 코드와 바깥 자료를 찾는다. */
export function checkPost(source) {
  let frontmatter, tree;
  try {
    const parsed = parseFrontmatter(source, { frontmatter: 'empty-with-spaces' });
    frontmatter = parsed.frontmatter;
    tree = mdxToMdast(parsed.content, { features: { frontmatter: false } });
  } catch {
    return [{ rule: '문법 오류' }];
  }
  // layout은 적힌 파일을 빌드에 불러온다.
  const found = 'layout' in frontmatter ? [{ line: 1, rule: 'layout' }] : [];
  const visit = (node) => {
    const rule = postRule(node);
    if (rule) found.push({ line: node.position?.start.line, rule });
    node.children?.forEach(visit);
  };
  visit(tree);
  return found;
}

/** 묶음의 문제를 모두 모아 돌려준다. 문제가 없으면 빈 배열이다. files에는 확인을 마친 내용이 들어 있다. */
export async function validate(dir, options = {}) {
  if (!existsSync(join(dir, 'manifest.json'))) return { problems: ['manifest.json이 없습니다.'] };
  const problems = [];
  const files = new Map();
  const present = new Set(walk(dir).map((path) => relative(dir, path).split(sep).join('/')));
  // 링크를 따라가면 묶음 밖의 파일을 읽으므로 아무것도 열기 전에 멈춘다.
  const special = [...present].filter((name) => !lstatSync(join(dir, name)).isFile());
  if (special.length) return { problems: special.map((name) => `${safeName(name, options)}  심볼릭 링크나 특수 파일`) };
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  } catch {
    return { problems: ['manifest.json을 읽을 수 없습니다.'] };
  }
  const { version, approvedBy, approvedAt, media = [], posts = [] } = manifest ?? {};
  if (![media, posts].every((list) => Array.isArray(list) && list.every((item) => typeof item?.file === 'string'))) return { problems: ['media와 posts는 file을 적은 목록이어야 합니다.'] };
  if (version !== 1) problems.push('version은 1이어야 합니다.');
  if (typeof approvedBy !== 'string' || !approvedBy.trim() || !/^\d{4}-\d\d-\d\d$/.test(approvedAt ?? '')) problems.push('승인한 사람(approvedBy)과 날짜(approvedAt)가 필요합니다.');
  if (!media.length && !posts.length) problems.push('가져올 자료가 없습니다.');
  // 원문이 아니라 해석한 값을 검사해야 \uXXXX로 적은 글자까지 보인다.
  for (const { line, rule } of findLeaks(JSON.stringify(manifest, null, 2), options)) problems.push(`manifest.json:${line}  ${rule}`);

  const listed = new Set(['manifest.json', ...[...media, ...posts].map(({ file }) => file)]);
  for (const name of present) if (!listed.has(name)) problems.push(`${safeName(name, options)}  목록에 없는 파일`);
  const verify = ({ file: name, sha256 }) => {
    const file = safeName(name, options);
    if (/^(?:[\\/]|[a-z]:)|(?:^|[\\/])\.\.(?:[\\/]|$)/i.test(name)) return problems.push('묶음 밖을 가리키는 파일 이름이 있습니다.') && null;
    if (!present.has(name)) return problems.push(`${file}  파일이 없습니다.`) && null;
    const bytes = readFileSync(join(dir, name));
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) return problems.push(`${file}  승인한 파일과 내용이 다릅니다(sha256).`) && null;
    files.set(name, bytes);
    return bytes;
  };
  for (const item of media) {
    const { id = '', kind, alt, caption } = item;
    const file = safeName(item.file, options);
    if (!slug.test(id)) problems.push(`${file}  id는 영문 소문자, 숫자, 붙임표로 적습니다.`);
    if (!kinds.includes(kind)) problems.push(`${file}  kind는 ${kinds.join(', ')} 가운데 하나입니다.`);
    if (!both(alt) || !both(caption)) problems.push(`${file}  한국어와 영어 설명(alt, caption)이 필요합니다.`);
    for (const check of checks) if (item.checks?.[check] !== true) problems.push(`${file}  '${check}' 확인이 빠졌습니다.`);
    const bytes = verify(item);
    if (!bytes) continue;
    const { format, width = 0, height = 0 } = await sharp(bytes).metadata().catch(() => ({}));
    if (!['jpeg', 'png', 'webp'].includes(format)) problems.push(`${file}  jpg, png, webp 이미지가 아닙니다.`);
    if (width < 1280 && height < 1280) problems.push(`${file}  긴 변이 1280픽셀보다 작습니다.`);
  }
  for (const post of posts) {
    const file = safeName(post.file, options);
    if (!slug.test(post.slug ?? '') || !['ko', 'en'].includes(post.lang)) problems.push(`${file}  slug나 lang이 잘못됐습니다.`);
    if (!post.file.endsWith('.mdx')) problems.push(`${file}  글은 mdx 파일이어야 합니다.`);
    const bytes = verify(post);
    if (!bytes) continue;
    for (const { line, rule } of [...checkBytes(post.file, bytes, options), ...checkPost(bytes.toString())]) problems.push(`${file}${line ? `:${line}` : ''}  ${rule}`);
  }
  return { problems, manifest, files };
}

/** validate가 확인한 내용만 쓴다. 파일을 다시 읽지 않는다. */
export async function write({ manifest, files }, root, { replace = false } = {}) {
  const jobs = [
    ...(manifest.media ?? []).map((item) => ({ item, path: join(root, 'src/content/media', `${item.id}.yaml`) })),
    ...(manifest.posts ?? []).map((post) => ({ post, path: join(root, 'src/content/news', post.lang, `${post.slug}.mdx`) })),
  ];
  const taken = jobs.filter(({ path }) => existsSync(path));
  if (taken.length && !replace) throw new Error(`이미 있는 자료입니다. 바꾸려면 --replace를 붙이십시오.\n${taken.map(({ path }) => path.slice(root.length)).join('\n')}`);
  for (const { item, post, path } of jobs) {
    if (post) {
      writeFileSync(path, files.get(post.file));
      continue;
    }
    // 촬영 정보를 지우고 긴 변을 2560픽셀로 줄인다.
    await sharp(files.get(item.file)).rotate().resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90, mozjpeg: true }).toFile(join(root, 'src/assets/media', `${item.id}.jpg`));
    const text = ({ ko, en }) => `\n  ko: ${JSON.stringify(ko)}\n  en: ${JSON.stringify(en)}`;
    writeFileSync(
      path,
      [
        `image: ../../assets/media/${item.id}.jpg`,
        `kind: ${item.kind}`,
        'reviewed: true',
        ...(Number.isInteger(item.gallery) ? [`gallery: ${item.gallery}`] : []),
        ...(item.press === true ? ['press: true'] : []),
        ...(item.focus ? [`focus: ${JSON.stringify(item.focus)}`] : []),
        `alt:${text(item.alt)}`,
        `caption:${text(item.caption)}`,
        '',
      ].join('\n'),
    );
  }
  return jobs.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
  if (!dir) {
    console.error('사용법: npm run import -- <묶음 폴더> [--write] [--replace]');
    process.exit(1);
  }
  const root = fileURLToPath(new URL('..', import.meta.url));
  const options = loadOptions(root);
  if (!options.terms.length) console.warn('비공개 용어 목록이 없어 일반 규칙만 검사했습니다.');
  const { problems, manifest, files } = await validate(dir, options);
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  if (process.argv.includes('--write')) {
    const count = await write({ manifest, files }, root, { replace: process.argv.includes('--replace') });
    console.log(`${count}개를 가져왔습니다. npm run verify로 확인하십시오.`);
  } else {
    console.log(`통과했습니다. 화면 ${manifest.media?.length ?? 0}개, 글 ${manifest.posts?.length ?? 0}개. 가져오려면 --write를 붙이십시오.`);
  }
}
