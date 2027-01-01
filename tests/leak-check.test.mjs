import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { checkBytes, checkHistory, findLeaks, parseTerms } from '../scripts/leak-check.mjs';

const at = (...parts) => parts.join('');
const rulesOf = (text, options) => findLeaks(text, options).map(({ rule }) => rule);

// 검사에 걸릴 값은 조각으로 나눠 적어 이 파일 자체는 통과하게 한다.
const token = 'a1'.repeat(18);
const mail = at('someone', '@', 'mail.com');
const bad = {
  '비밀 키': [at('-----BEGIN RSA PRIV', 'ATE KEY-----')],
  '접근 토큰': [at('gh', 'p_', token), at('Bea', 'rer ', token), at('ey', 'J0eXAiOiJK.ey', 'J1c2VyIjoxfQ.', token), at('sk', '_live_', token), at('sk', '-proj-', token)],
  '웹훅 주소': [at('https://hooks.slack', '.com/services/T0')],
  '인증 정보로 보이는 값': [at('api_', 'key: "', 'q8Zr2LmP0xWv', '"'), at('API_', 'KEY=', token), at('https://user:', 'pass1@localhost')],
  '개인 컴퓨터 경로': [at('/ho', 'me/someone/game/'), at('/ho', 'me/someone'), at('/Us', 'ers/홍길동/그림'), at('C:', '\\Users\\someone\\shot.png'), at('D:', '\\게임\\장면.png'), at('/mn', 't/c/work')],
  '다른 저장소의 PR·이슈 번호': [at('someone/game', '#12')],
  '게임 엔진 내부 경로': [at('res:', '//scenes/main')],
  '작업 도구의 세션 주소': [at('https://claude', '.ai/code/session_1'), at('https://chatgpt', '.com/share/1')],
  '이메일 주소': [mail, mail.replace('@', '&#64;'), mail.replace('@', '%40')],
};
for (const [rule, texts] of Object.entries(bad)) {
  test(`${rule}을(를) 찾는다`, () => {
    for (const text of texts) assert.deepEqual(rulesOf(text), [rule]);
  });
}

test('같은 소유자의 다른 저장소 주소만 막는다', () => {
  const options = { owner: 'owner', repo: 'site' };
  for (const text of ['https://github.com/owner/site/issues', '저장소는 https://github.com/Owner/site.', 'git@github.com:owner/site.git', 'https://github.com/another/library']) assert.deepEqual(rulesOf(text, options), []);
  for (const text of ['https://github.com/owner/game', 'https://raw.githubusercontent.com/owner/game/main/a.txt', 'https://api.github.com/repos/owner/game']) assert.deepEqual(rulesOf(text, options), ['이 저장소가 아닌 저장소 주소']);
});

test('평범한 글과 코드는 통과한다', () => {
  assert.deepEqual(rulesOf("noreply@example.com\nimport x from '@astrojs/mdx';\ncolor: #123456;\n/news/last-seen/#toc\nicon@2x.webp\nastro@7.5.5\n.sk-loading-indicator-dots {}\nsecret: process.env.SECRET"), []);
});

test('PR 번호는 파일에서만 막는다', () => {
  const text = at('PR ', '#12에서 고쳤다');
  assert.deepEqual(rulesOf(text), []);
  assert.deepEqual(rulesOf(text, { file: true }), ['PR·이슈 번호']);
});

test('비공개 용어는 번호로만 알린다', () => {
  const terms = parseTerms('# 설명\n감춘 낱말\nre:secret\\s+plan');
  assert.equal(terms.length, 2);
  assert.deepEqual(findLeaks('첫 줄\n감춘낱말이 있다\nSecret  Plan', { terms }), [
    { line: 2, rule: '비공개 용어 #1' },
    { line: 3, rule: '비공개 용어 #2' },
  ]);
});

test('비공개 용어를 달리 적어도 찾는다', () => {
  const terms = parseTerms('감춘낱말\nhidden-name');
  const korean = ['감춘 낱말', '감 춘·낱_말', '문장 끝의 감춘\n낱말', '&#44048;&#xCD98;낱말', '\\uac10\\ucd98\\ub0b1\\ub9d0', encodeURIComponent('감춘낱말'), '감\u200b춘낱말', '감<b>춘</b>&nbsp;낱말', '감<!-- -->춘낱말', '감춘낱말'.normalize('NFD')];
  for (const text of korean) assert.deepEqual(rulesOf(text, { terms }), ['비공개 용어 #1'], text);
  for (const text of ['Hidden Name', 'hidden_name', 'hiddenName', 'ｈｉｄｄｅｎ name']) assert.deepEqual(rulesOf(text, { terms }), ['비공개 용어 #2'], text);
  for (const text of ['감춘\n\n낱말', 'hid den name', '감춘 것은 낱말']) assert.deepEqual(rulesOf(text, { terms }), [], text);
});

test('용어가 잘못 적혀도 오류에 용어를 싣지 않는다', () => {
  assert.throws(() => parseTerms('낱말\nre:감춘(낱말'), (error) => error.message === '비공개 용어 #2의 정규식이 잘못됐습니다.' && !error.cause && !error.stack.includes('감춘'));
  assert.throws(() => parseTerms('re:감춘|'), (error) => /비공개 용어 #1/.test(error.message) && !error.stack.includes('감춘'));
});

test('허용한 형식과 깨끗한 이미지만 받는다', async () => {
  const image = sharp({ create: { width: 64, height: 64, channels: 4, background: '#1b1d1f' } });
  const rules = (name, bytes) => checkBytes(name, Buffer.from(bytes)).map(({ rule }) => rule);
  const clean = { jpg: await image.clone().jpeg({ progressive: true }).toBuffer(), png: await image.clone().png().toBuffer(), webp: await image.clone().webp().toBuffer(), avif: await image.clone().avif().toBuffer() };
  for (const [type, bytes] of Object.entries(clean)) {
    assert.deepEqual(rules(`src/assets/scenes/a.${type}`, bytes), []);
    const tagged = await sharp(bytes).withExif({ IFD0: { Artist: 'someone' } }).toBuffer();
    assert.deepEqual(rules(`a.${type}`, tagged), ['이미지에 남은 촬영·편집 정보'], type);
    assert.deepEqual(rules(`a.${type}`, Buffer.concat([bytes, Buffer.from('덧붙인 내용')])), ['이미지에 남은 촬영·편집 정보'], type);
  }
  assert.deepEqual(rules('a.png', clean.jpg), ['확장자와 다른 내용']);
  for (const name of ['main.tscn', 'clip.mov', 'a.zip', '.env', 'id_rsa', 'a.gif']) assert.deepEqual(rules(name, 'x'), ['허용하지 않는 형식'], name);
  assert.deepEqual(rules('a.txt', Buffer.from('글', 'utf16le')), ['글자로 읽을 수 없는 내용']);
  assert.deepEqual(rules('a.md', 'a\0b'), ['글자로 읽을 수 없는 내용']);
  assert.deepEqual(rules('src/content/scenes/a.yaml', 'order: 1\n'), []);
  assert.deepEqual(rules('a.txt', 'x'.repeat(6 * 1024 * 1024 + 1)), ['6MB를 넘는 파일']);
});

/** mp4의 조각 하나. 이름 앞에 전체 길이를 적는다. */
const box = (name, ...parts) => {
  const body = Buffer.concat(parts.map((part) => Buffer.from(part)));
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8);
  head.write(name, 4, 'latin1');
  return Buffer.concat([head, body]);
};
const video = ({ sound = [], tail = [], size = 0, codec = 'avc1', late = false } = {}) => {
  const stsd = box('stsd', Buffer.alloc(8), box(codec, 'x'));
  const moov = box('moov', box('mvhd', 'x'), box('trak', box('tkhd', 'x'), box('mdia', box('mdhd', 'x'), box('minf', box('vmhd', 'x'), box('stbl', stsd)))), ...sound);
  const mdat = box('mdat', Buffer.alloc(size));
  return Buffer.concat([box('ftyp', 'isom'), ...(late ? [mdat, moov] : [moov, mdat]), ...tail]);
};

test('소리와 편집 정보가 없는 8MB 이하의 H.264 영상만 받는다', () => {
  const rules = (bytes, name = 'src/assets/video/a.mp4') => checkBytes(name, bytes).map(({ rule }) => rule);
  assert.deepEqual(rules(video()), []);
  assert.deepEqual(rules(Buffer.from('x')), ['확장자와 다른 내용']);
  const left = {
    소리: video({ sound: [box('trak', box('mdia', box('minf', box('smhd', 'x'))))] }),
    '편집 정보': video({ sound: [box('udta', box('meta', '만든 사람'))] }),
    '덧붙인 조각': video({ tail: [box('uuid', 'x')] }),
    '덧붙인 글': video({ tail: [Buffer.from('덧붙인 내용')] }),
    '잘린 파일': video({ size: 64 }).subarray(0, -8),
  };
  for (const [name, bytes] of Object.entries(left)) assert.deepEqual(rules(bytes), ['영상에 남은 소리나 촬영·편집 정보'], name);
  assert.deepEqual(rules(video({ codec: 'hvc1' })), ['H.264가 아닌 영상']);
  assert.deepEqual(rules(video({ late: true })), ['재생 정보(moov)가 뒤에 있는 영상']);
  // 영상의 한도는 다른 파일의 6MB보다 크다.
  assert.deepEqual(rules(video({ size: 7 * 1024 * 1024 })), []);
  assert.deepEqual(rules(video({ size: 8 * 1024 * 1024 })), ['8MB를 넘는 파일']);
});

// 아래 시험은 임시 폴더에 만든 저장소에서 한다.
const identity = { GIT_AUTHOR_NAME: 'dev', GIT_AUTHOR_EMAIL: 'dev@example.com', GIT_COMMITTER_NAME: 'dev', GIT_COMMITTER_EMAIL: 'dev@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
function makeRepo(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'leak-')));
  t.after(() => rmSync(dir, { recursive: true }));
  const git = (args, env) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, ...identity, ...env } }).trim();
  const put = (name, content) => {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  };
  const commit = (message, env) => git(['add', '-A']) + git(['commit', '--allow-empty', '-qm', message], env);
  git(['init', '-qb', 'main']);
  git(['remote', 'add', 'origin', 'https://github.com/owner/site']);
  put('README.md', '공개 글\n');
  commit('시작');
  return { dir, git, put, commit };
}
const terms = parseTerms('감춘 낱말');
const secret = '감춘 낱말\n';
const history = {
  '지운 파일의 내용': [({ put, commit, git }) => (put('a.md', secret), commit('추가'), git(['rm', '-q', 'a.md']), commit('삭제')), /이력의 \w{7} a\.md:1 {2}비공개 용어 #1/],
  '바꾸기 전의 파일 이름': [({ put, commit, git }) => (put('감춘낱말.md', '글\n'), commit('추가'), git(['mv', '감춘낱말.md', 'a.md']), commit('이름')), /\(이름을 가린 파일\) {2}이름에 비공개 용어 #1/],
  '지운 금지 파일': [({ put, commit, git }) => (put('a.zip', 'x'), commit('추가'), git(['rm', '-q', 'a.zip']), commit('삭제')), /a\.zip {2}허용하지 않는 형식/],
  '병합 커밋에서만 더한 내용': [
    ({ put, commit, git }) => {
      git(['switch', '-qc', 'other']);
      commit('곁가지');
      git(['switch', '-q', 'main']);
      commit('본가지');
      git(['merge', '-q', '--no-commit', '--no-ff', 'other']);
      put('a.md', secret);
      commit('병합');
      git(['rm', '-q', 'a.md']);
      commit('삭제');
    },
    /a\.md:1 {2}비공개 용어 #1/,
  ],
  '커밋 메시지': [({ commit }) => commit(`제목\n\n${secret}`), /커밋 \w{7} {2}비공개 용어 #1/],
  '커밋 메시지의 이메일': [({ commit }) => commit(`글\n\n${mail}`), /커밋 \w{7} {2}이메일 주소/],
  '작성자 이름': [({ commit }) => commit('글', { GIT_AUTHOR_NAME: '감춘낱말' }), /커밋 \w{7} {2}비공개 용어 #1/],
  '태그 메시지': [({ git }) => git(['tag', '-am', secret, 'v1']), /태그 \w{7} {2}비공개 용어 #1/],
  '태그 이름': [({ git }) => git(['tag', '감춘-낱말']), /브랜치나 태그의 이름 {2}비공개 용어 #1/],
  '브랜치 이름': [({ git }) => git(['branch', 'work/감춘-낱말']), /브랜치나 태그의 이름 {2}비공개 용어 #1/],
  '다른 브랜치의 파일': [({ put, commit, git }) => (git(['switch', '-qc', 'other']), put('a.md', secret), commit('추가'), git(['switch', '-q', 'main'])), /a\.md:1 {2}비공개 용어 #1/],
  '태그로만 남은 파일': [({ put, git }) => (put('a.md', secret), git(['tag', 'blob', git(['hash-object', '-w', 'a.md'])])), /이력의 \w{7} {2}태그가 파일을 바로 가리킴/],
  '심볼릭 링크': [({ dir, commit, git }) => (symlinkSync('../../밖', join(dir, 'link')), commit('추가'), git(['rm', '-q', 'link']), commit('삭제')), /link {2}심볼릭 링크/],
};
for (const [name, [change, message]] of Object.entries(history)) {
  test(`이력에서 ${name}을(를) 찾는다`, (t) => {
    const repo = makeRepo(t);
    assert.deepEqual(checkHistory(repo.dir, { terms }), []);
    change(repo);
    const output = checkHistory(repo.dir, { terms }).join('\n');
    assert.match(output, message);
    assert.doesNotMatch(output, /감춘/);
  });
}

test('커밋 작성자의 이메일은 막지 않는다', (t) => {
  const { dir, commit } = makeRepo(t);
  commit('글', { GIT_AUTHOR_EMAIL: mail, GIT_COMMITTER_EMAIL: mail });
  assert.deepEqual(checkHistory(dir, { terms }), []);
});

test('범위를 좁히면 지금 브랜치의 이력만 본다', (t) => {
  const { dir, git, put, commit } = makeRepo(t);
  git(['switch', '-qc', 'other']);
  put('a.md', secret);
  commit('추가');
  git(['switch', '-q', 'main']);
  assert.deepEqual(checkHistory(dir, { terms }, { all: false }), []);
  git(['switch', '-q', 'other']);
  assert.match(checkHistory(dir, { terms }, { all: false }).join(), /a\.md:1 {2}비공개 용어 #1/);
});

test('잘린 이력은 통과시키지 않는다', (t) => {
  const { dir, git, commit } = makeRepo(t);
  commit('둘째');
  git(['clone', '-q', '--depth=1', `file://${dir}`, 'shallow']);
  assert.match(checkHistory(join(dir, 'shallow'), {}).join(), /이력이 잘려/);
});

/** 스크립트를 임시 저장소에 복사해 명령으로 돌린다. */
function run(t, args, env = {}, change = () => {}) {
  const repo = makeRepo(t);
  mkdirSync(join(repo.dir, 'scripts'));
  copyFileSync(new URL('../scripts/leak-check.mjs', import.meta.url), join(repo.dir, 'scripts/leak-check.mjs'));
  change(repo);
  const { PRIVATE_TERMS, GITHUB_REPOSITORY, GITHUB_ACTIONS, PR_TITLE, PR_BODY, PR_BRANCH, ...clean } = process.env;
  const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/leak-check.mjs', ...args], { cwd: repo.dir, encoding: 'utf8', env: { ...clean, ...env } });
  return { status, output: stdout + stderr };
}

test('용어 목록이 없으면 경고하고, 배포에서는 실패한다', (t) => {
  const warned = run(t, [], { GITHUB_ACTIONS: 'true' });
  assert.equal(warned.status, 0);
  assert.match(warned.output, /::warning::비공개 용어 목록이 없어/);
  const required = run(t, ['--require-terms']);
  assert.equal(required.status, 1);
  assert.match(required.output, /PRIVATE_TERMS 시크릿/);
  assert.equal(run(t, ['--require-terms'], { PRIVATE_TERMS: '감춘 낱말' }).status, 0);
  assert.equal(run(t, ['--require-term']).status, 1);
});

test('명령의 출력에 비공개 용어가 나오지 않는다', (t) => {
  const wrong = run(t, ['--history'], { PRIVATE_TERMS: 're:감춘(낱말' });
  assert.equal(wrong.status, 1);
  assert.equal(wrong.output, '비공개 용어 #1의 정규식이 잘못됐습니다.\n');
  const found = run(t, ['--history'], { PRIVATE_TERMS: '감춘 낱말' }, ({ put, commit }) => (put('감춘 낱말/감춘 낱말.md', secret), commit(secret)));
  assert.equal(found.status, 1);
  assert.match(found.output, /비공개 용어 #1/);
  assert.doesNotMatch(found.output, /감춘/);
});

test('PR의 제목, 본문, 브랜치 이름을 글자 그대로 검사한다', (t) => {
  const hostile = '"; echo $(touch hacked) `touch hacked` #';
  const { status, output } = run(t, [], { PRIVATE_TERMS: '감춘 낱말', PR_TITLE: `${hostile} 감춘 낱말`, PR_BODY: `소개\n\n${bad['작업 도구의 세션 주소'][0]}`, PR_BRANCH: 'work/감춘-낱말' });
  assert.equal(status, 1);
  assert.match(output, /PR 제목:1 {2}비공개 용어 #1\nPR 본문:3 {2}작업 도구의 세션 주소\nPR 브랜치 이름:1 {2}비공개 용어 #1/);
  assert.equal(run(t, [], { PRIVATE_TERMS: '감춘 낱말', PR_TITLE: hostile, PR_BODY: '', PR_BRANCH: 'work/site' }).status, 0);
});

test('아직 올리지 않은 심볼릭 링크도 깨졌든 아니든 막는다', (t) => {
  const { status, output } = run(t, [], {}, ({ dir }) => (symlinkSync('README.md', join(dir, 'ok.md')), symlinkSync('없는 파일', join(dir, 'broken.md'))));
  assert.equal(status, 1);
  assert.match(output, /broken\.md {2}심볼릭 링크.*\nok\.md {2}심볼릭 링크/);
});

test('워크플로는 바깥에서 온 값을 셸 명령에 끼우지 않는다', () => {
  const dir = new URL('../.github/workflows/', import.meta.url);
  for (const name of readdirSync(dir)) {
    const source = readFileSync(new URL(name, dir), 'utf8');
    assert.doesNotMatch(source, /^\s*(?:- )?run:.*\$\{\{/m, name);
    assert.doesNotMatch(source, /run: *[|>]/, `${name}: run은 한 줄로 적는다`);
    for (const setting of ["IBM_TELEMETRY_DISABLED: 'true'", "ASTRO_TELEMETRY_DISABLED: '1'"]) assert.ok(source.includes(setting), `${name}: ${setting}`);
  }
});
