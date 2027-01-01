import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { checkPost, validate, write } from '../scripts/import-package.mjs';
import { parseTerms } from '../scripts/leak-check.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const text = { ko: '밤의 교차로', en: 'An intersection at night' };

async function makePackage(t, change = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'package-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const image = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#1b1d1f' } }).withExif({ IFD0: { Artist: 'someone' } }).jpeg().toBuffer();
  const post = Buffer.from('---\ntitle: 글\n---\n\n본문입니다.\n');
  writeFileSync(join(dir, 'crossing.jpg'), image);
  writeFileSync(join(dir, 'post.mdx'), post);
  const manifest = {
    version: 1,
    approvedBy: 'owner',
    approvedAt: '2027-01-02',
    media: [{ id: 'crossing', file: 'crossing.jpg', sha256: hash(image), kind: 'gameplay', alt: text, caption: text, gallery: 3, checks: { hud: true, trademarks: true, spoilers: true, rights: true } }],
    posts: [{ slug: 'new-post', lang: 'ko', file: 'post.mdx', sha256: hash(post) }],
  };
  change(manifest, dir);
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  return { dir, manifest };
}

test('승인된 묶음을 가져오고 촬영 정보를 지운다', async (t) => {
  const { dir } = await makePackage(t);
  const checked = await validate(dir);
  assert.deepEqual(checked.problems, []);
  const root = mkdtempSync(join(tmpdir(), 'site-'));
  t.after(() => rmSync(root, { recursive: true }));
  for (const path of ['src/assets/media', 'src/content/media', 'src/content/news/ko']) mkdirSync(join(root, path), { recursive: true });
  // 검사한 뒤에 파일이 바뀌어도 검사한 내용만 쓴다.
  writeFileSync(join(dir, 'post.mdx'), '바뀐 글');
  assert.equal(await write(checked, root), 2);
  assert.match(readFileSync(join(root, 'src/content/news/ko/new-post.mdx'), 'utf8'), /본문입니다/);
  assert.equal((await sharp(join(root, 'src/assets/media/crossing.jpg')).metadata()).exif, undefined);
  assert.match(readFileSync(join(root, 'src/content/media/crossing.yaml'), 'utf8'), /reviewed: true\ngallery: 3/);
  await assert.rejects(write(checked, root), /이미 있는 자료/);
  assert.equal(await write(checked, root, { replace: true }), 2);
});

const rejected = {
  '승인 기록이 없으면': [(m) => delete m.approvedBy, /승인한 사람/],
  '승인 뒤에 파일이 바뀌면': [(_, dir) => writeFileSync(join(dir, 'post.mdx'), '바뀐 글'), /내용이 다릅니다/],
  '목록에 없는 파일이 섞이면': [(_, dir) => writeFileSync(join(dir, 'notes.txt'), ''), /notes\.txt {2}목록에 없는/],
  '확인하지 않은 항목이 있으면': [(m) => delete m.media[0].checks.trademarks, /'trademarks' 확인/],
  '영어 설명이 없으면': [(m) => (m.media[0].alt = { ko: '설명' }), /한국어와 영어 설명/],
  '묶음 밖의 파일을 가리키면': [(m) => (m.posts[0].file = '../post.mdx'), /묶음 밖/],
  '하위 폴더를 거쳐 묶음 밖을 가리키면': [(m) => (m.media[0].file = 'a/../../crossing.jpg'), /묶음 밖/],
  '절대 경로를 가리키면': [(m) => (m.posts[0].file = '/post.mdx'), /묶음 밖/],
  'slug로 다른 폴더에 쓰려고 하면': [(m) => (m.posts[0].slug = '../../post'), /slug나 lang/],
  'id로 다른 폴더에 쓰려고 하면': [(m) => (m.media[0].id = '../crossing'), /id는 영문 소문자/],
  '목록의 형식이 다르면': [(m) => (m.posts = [null]), /목록이어야/],
  '심볼릭 링크가 있으면': [(_, dir) => (rmSync(join(dir, 'post.mdx')), symlinkSync('crossing.jpg', join(dir, 'post.mdx'))), /post\.mdx {2}심볼릭 링크/],
  '폴더 링크가 있으면': [(_, dir) => symlinkSync('..', join(dir, 'more')), /more {2}심볼릭 링크/],
  '글에 실행 코드가 있으면': [(m, dir) => replacePost(m, dir, '---\ntitle: 글\n---\n\n본문 {1 + 1}\n'), /post\.mdx:5 {2}중괄호 안의 실행 코드/],
};
function replacePost(manifest, dir, source) {
  writeFileSync(join(dir, 'post.mdx'), source);
  manifest.posts[0].sha256 = hash(source);
}
for (const [name, [change, message]] of Object.entries(rejected)) {
  test(`${name} 거절한다`, async (t) => {
    const { dir } = await makePackage(t, change);
    assert.match((await validate(dir)).problems.join('\n'), message);
  });
}

test('manifest에 달리 적은 비공개 용어를 번호로만 알린다', async (t) => {
  const { dir } = await makePackage(t, (m) => (m.media[0].caption = { ko: '감춘 낱말이 보인다', en: 'Night' }));
  const path = join(dir, 'manifest.json');
  writeFileSync(path, readFileSync(path, 'utf8').replace(/[가-힣]/g, (it) => `\\u${it.charCodeAt(0).toString(16)}`));
  writeFileSync(join(dir, '감춘 낱말.txt'), '');
  const output = (await validate(dir, { terms: parseTerms('감춘낱말') })).problems.join('\n');
  assert.match(output, /manifest\.json:\d+ {2}비공개 용어 #1\n\(이름을 가린 파일\) {2}목록에 없는 파일/);
  assert.doesNotMatch(output, /감춘/);
});

const rulesOf = (source) => checkPost(source).map(({ rule }) => rule);
const posts = {
  'import나 export': ["import fs from 'node:fs'", 'export const a = 1'],
  '중괄호 안의 실행 코드': ['글 {process.env.HOME} 글', '{1 + 1}', '<Note>글 {1}</Note>', '- 목록 {1}'],
  '글자가 아닌 속성': ['<Shot id={1} />', '<Shot {...a} />', '<Note set:html="글" />', '<Note client:load="" />'],
  'Shot, Compare, Timelapse, Diagram, Note 밖의 태그': ['<script>1</script>', '<iframe src="https://example.com" />', '글 <b>글</b>', '<>글</>', '<Note.Item />'],
  '<Shot>으로 넣지 않은 이미지': ['![글](https://example.com/a.png)', '![글](a.png)'],
  '허용하지 않는 링크': ['[글](javascript:alert)', '[글][가]\n\n[가]: data:text/html,1'],
  layout: ['---\nlayout: ./a.astro\n---\n글', '\n+++\nlayout = "a"\n+++\n글'],
  '문법 오류': ['<div', '---\na: [\n---\n글'],
};
for (const [rule, sources] of Object.entries(posts)) {
  test(`글의 ${rule}을(를) 거절한다`, () => {
    for (const source of sources) assert.deepEqual(rulesOf(source), [rule], source);
  });
}

test('머리글처럼 꾸민 둘째 구역도 본문으로 검사한다', () => {
  assert.deepEqual(rulesOf('---\ntitle: 글\n---\n---\n{1 + 1}\n\n---\n글\n'), ['중괄호 안의 실행 코드']);
});

test('실린 글에는 실행 코드가 없다', () => {
  const news = new URL('../src/content/news/', import.meta.url);
  const names = readdirSync(news, { recursive: true }).filter((name) => name.endsWith('.mdx'));
  assert.ok(names.length);
  for (const name of names) assert.deepEqual(checkPost(readFileSync(new URL(name, news), 'utf8')), [], name);
});
