/**
 * 공개하면 안 되는 정보가 저장소나 빌드 결과에 들어갔는지 검사한다.
 *
 *   npm run leak                       추적 중이거나 새로 만든 파일
 *   npm run leak -- --dist             빌드 결과(dist)
 *   npm run leak -- --history          지금 브랜치의 모든 커밋과 그동안 올린 파일까지
 *   npm run leak -- --history --all    모든 브랜치와 태그까지. 공개하거나 배포하기 전에 쓴다.
 *   npm run leak -- --require-terms    비공개 용어 목록이 없으면 실패한다(배포에서 쓴다)
 *
 * 여기에는 어느 프로젝트에나 통하는 규칙만 둔다. 이 게임에만 해당하는 낱말은 저장소에 적지 않고
 * PRIVATE_TERMS 환경 변수(CI에서는 시크릿)나 추적하지 않는 .private-terms 파일에서 읽는다.
 * 한 줄에 하나씩 적고, re:로 시작하면 정규식으로 다룬다. 결과에는 낱말 대신 번호만 나온다.
 * PR의 제목, 본문, 브랜치 이름은 PR_TITLE, PR_BODY, PR_BRANCH 환경 변수로 받는다.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const MAX_MB = 6;
/** 저장소에는 짧은 무음 영상만 둔다. */
const MAX_VIDEO_MB = 8;
const HIDDEN = '(이름을 가린 파일)';

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const publicEmail = /@(?:users\.noreply\.github\.com|example\.(?:com|org))$|^(?:noreply|no-reply)@|^git@github\.com$/i;

/** [이름, 정규식, 걸린 것 가운데 정말 문제인 것만 고르는 함수] */
const rules = [
  ['비밀 키', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ['접근 토큰', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{20,}|xox[abprs]-[\w-]{10,}|npm_[A-Za-z0-9]{30,}|(?<!-)sk-(?=[\w-]*\d)[\w-]{20,}|[rs]k_(?:live|test)_\w{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}|Bearer +(?=\S*\d)[\w.~+/-]{20,})/g],
  ['웹훅 주소', /hooks\.slack\.com\/services\/\w|discord(?:app)?\.com\/api\/webhooks\/\d/gi],
  ['인증 정보로 보이는 값', /(?:password|passwd|secret|api[_-]?key|(?:access|auth)[_-]?token)["']?[ \t]*[:=][ \t]*(?:["'][^"'\s$]{8,}["']|(?=[\w+/-]*\d)(?=[\w+/-]*[a-z])[\w+/-]{16,})|:\/\/[^\s/:@"'`]+:[^\s/@"'`$]+@/gi],
  ['개인 컴퓨터 경로', /(?<![\w.}-])\/(?:(?:home|Users)\/(?!runner\b)[^\s/"'`<>()[\]|\\]+|(?:root|tmp)\/[\w.-]+|mnt\/[a-z]\/)|(?<![\w\\])[A-Z]:\\{1,2}[^\s\\/:*?"'<>|()[\]]+\\|file:\/\/\//g],
  ['다른 저장소의 PR·이슈 번호', /(?<![\w/.-])[A-Za-z0-9][\w-]*\/[\w.-]+#\d+\b/g],
  // 커밋과 PR에서는 이 저장소의 번호를 말할 수 있으므로 파일에서만 막는다.
  ['PR·이슈 번호', /(?<![\w-])(?:PR|issue|이슈) ?#\d+/gi, (_, { file }) => file],
  ['게임 엔진 내부 경로', /\b(?:res|uid):\/\/\w/g],
  ['작업 도구의 세션 주소', /claude\.ai\/(?:code|chat|share)\/\w|Claude-Sessio[n]:|chatgpt\.com\/(?:c|g|share|codex)\//gi],
  ['이메일 주소', /(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi, ([address]) => !publicEmail.test(address) && !/\.(?:m?js|ts|css|svg|png|jpe?g|webp|avif)$/i.test(address)],
  [
    '이 저장소가 아닌 저장소 주소',
    /(?:api\.github\.com\/repos\/|raw\.githubusercontent\.com\/|github\.com[/:])([\w-]+)\/([\w.-]+)/gi,
    ([, owner, repo], own) => own.owner && same(owner, own.owner) && !same(repo.replace(/\.+$/, '').replace(/\.git$/i, ''), own.repo),
  ],
];

// 용어의 글자 사이에 끼어도 같은 말로 보는 것. 줄바꿈은 한 번까지만 허용한다.
const gap = '[ \\t·*_~-]*(?:\\n[ \\t·*_~>-]*)?';

/** 한글은 어디서 띄어 써도, 영문은 용어에 띄어쓰기나 붙임표가 있는 자리에서만 띄어 써도 찾는다. */
function literal(term) {
  const pieces = term.normalize('NFKC').split(/[\s_-]+|(?<=[가-힣])|(?=[가-힣])/);
  return pieces.filter(Boolean).map((piece) => piece.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join(gap);
}

export function parseTerms(source) {
  return source
    .split(/\r?\n/)
    .map((line) => line.trim().normalize('NFC'))
    .filter((line) => line && !line.startsWith('#'))
    .map((line, index) => {
      let term;
      try {
        term = new RegExp(line.startsWith('re:') ? line.slice(3) : literal(line), 'gimu');
      } catch {
        // 원래 오류에는 용어가 그대로 들어 있어 넘기지 않는다.
        throw new Error(`비공개 용어 #${index + 1}의 정규식이 잘못됐습니다.`);
      }
      if (''.search(term) === 0) throw new Error(`비공개 용어 #${index + 1}이(가) 빈 글자에도 걸립니다.`);
      return term;
    });
}

const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', commat: '@', period: '.', sol: '/', bsol: '\\', colon: ':', num: '#', lowbar: '_', hyphen: '-', middot: '·' };
const character = (code) => (code < 32 || code > 0x10ffff ? ' ' : String.fromCodePoint(code));

/** 엔티티, \uXXXX, \n, 퍼센트 표기를 글자로 풀고 보이지 않는 글자를 뺀다. 줄 번호는 그대로다. */
function decode(text) {
  return text
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, decimal, hex, name) => (name ? (named[name.toLowerCase()] ?? all) : character(decimal ? Number(decimal) : parseInt(hex, 16))))
    .replace(/\\u(?:\{([\da-f]{1,6})\}|([\da-f]{4}))|\\x([\da-f]{2})/gi, (_, ...hex) => character(parseInt(hex.slice(0, 3).find(Boolean), 16)))
    .replace(/\\[nrt]/g, ' ')
    .replace(/(?:%[\da-f]{2})+/gi, (all) => {
      try {
        return decodeURIComponent(all).replace(/\s/g, ' ');
      } catch {
        return all;
      }
    })
    .replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g, '')
    .normalize('NFKC');
}
/** 낱말 가운데에 낀 태그와 주석을 뺀다. */
const untag = (text) => text.replace(/<!--(?:(?!<!--)[^])*?-->|<\/?(?:a|abbr|b|br|code|em|i|mark|small|span|strong|sub|sup|u|wbr)\b[^<>]*>/gi, (tag) => tag.replace(/[^\n]/g, ''));

/** 글 한 덩어리에서 걸린 규칙과 줄 번호를 돌려준다. 걸린 내용은 돌려주지 않는다. */
export function findLeaks(text, { terms = [], owner = '', repo = '', file = false } = {}) {
  const plain = text.replace(/\r\n?/g, '\n').normalize('NFC');
  const decoded = decode(plain);
  const found = new Map();
  for (const copy of new Set([plain, decoded, untag(decoded)])) {
    for (const [rule, pattern, keep] of [...rules, ...terms.map((term, n) => [`비공개 용어 #${n + 1}`, term])]) {
      for (const match of copy.matchAll(pattern)) {
        if (keep && !keep(match, { owner, repo, file })) continue;
        const line = copy.slice(0, match.index).split('\n').length;
        found.set(`${line} ${rule}`, { line, rule });
      }
    }
  }
  return [...found.values()].sort((a, b) => a.line - b.line);
}

const textFiles = /(?:\.(?:astro|ts|js|mjs|py|css|md|mdx|ya?ml|json|svg|txt|html|xml)|(?:^|\/)\.git(?:ignore|attributes))$/i;
const signatures = { jpg: /^\xff\xd8\xff/, jpeg: /^\xff\xd8\xff/, png: /^\x89PNG\r\n\x1a\n/, webp: /^RIFF[^]{4}WEBP/, avif: /^[^]{4}ftypavi[fs]/, woff2: /^wOF2/, mp4: /^[^]{4}ftyp/ };
// 그림을 그리는 데 필요한 조각. 이 밖의 조각에는 촬영·편집 정보가 들어갈 수 있다.
const pictureParts = /^(?:JFIF|DQT|DHT|DRI|SOF|SOS|EOI|IHDR|PLTE|IDAT|IEND|tRNS|pHYs|gAMA|cHRM|sRGB|sBIT|bKGD|acTL|fcTL|fdAT|VP8[ LX]|ALPH|ANIM|ANMF|ftyp|meta|mdat|free)$/;
// 소리 없는 영상 한 줄기를 재생하는 데 필요한 조각. 소리(smhd), 자막, 편집 정보(udta, meta, uuid)는 들어 있지 않다.
const videoFolders = /^(?:moov|trak|edts|mdia|minf|dinf|stbl)$/;
const videoParts = /^(?:ftyp|moov|mvhd|trak|tkhd|edts|elst|mdia|mdhd|hdlr|minf|vmhd|dinf|dref|stbl|stsd|stts|ctts|cslg|stss|stsz|stsc|stco|co64|sdtp|sgpd|sbgp|mdat|free|wide)$/;
const jpegParts = { 0xe0: 'JFIF', 0xdb: 'DQT', 0xc4: 'DHT', 0xdd: 'DRI', 0xc0: 'SOF', 0xc1: 'SOF', 0xc2: 'SOF', 0xda: 'SOS', 0xd9: 'EOI' };

/** 이미지 파일을 이루는 조각의 이름을 차례로 돌려준다. */
function* partsOf(type, bytes) {
  const name = (at) => bytes.toString('latin1', at, at + 4);
  if (type === 'png') {
    for (let at = 8; at < bytes.length; at += 12 + bytes.readUInt32BE(at)) yield name(at + 4);
  } else if (type === 'webp') {
    for (let at = 12; at < bytes.length; ) {
      yield name(at);
      const size = bytes.readUInt32LE(at + 4);
      at += 8 + size + (size % 2);
    }
  } else if (type === 'avif') {
    for (let at = 0; at < bytes.length; at += bytes.readUInt32BE(at) || bytes.length) yield name(at + 4);
    if (/Exif|application\/rdf\+xml/.test(bytes.toString('latin1'))) yield 'Exif';
  } else {
    for (let at = 2; at < bytes.length; ) {
      const part = bytes[at] === 0xff ? jpegParts[bytes[at + 1]] : undefined;
      yield part;
      at += part === 'EOI' ? 2 : 2 + bytes.readUInt16BE(at + 2);
      // 압축한 그림 자료는 다음 표식이 나올 때까지 건너뛴다.
      if (part === 'SOS') while (at < bytes.length && !(bytes[at] === 0xff && bytes[at + 1] && (bytes[at + 1] & 0xf8) !== 0xd0)) at++;
    }
  }
}

/** 영상 파일을 이루는 조각의 이름과 내용을 안쪽까지 차례로 돌려준다. */
export function* videoPartsOf(bytes, at = 0, end = bytes.length) {
  while (at < end) {
    const name = bytes.toString('latin1', at + 4, at + 8);
    let head = 8;
    let size = bytes.readUInt32BE(at);
    if (size === 1) {
      head = 16;
      size = Number(bytes.readBigUInt64BE(at + 8));
    } else if (size === 0) size = end - at;
    if (size < head || at + size > end) throw new Error('조각의 길이가 맞지 않는다.');
    yield { name, body: bytes.subarray(at + head, at + size) };
    if (videoFolders.test(name)) yield* videoPartsOf(bytes, at + head, at + size);
    at += size;
  }
}

/** 영상 파일의 문제를 돌려준다. */
function videoRules(bytes) {
  const extra = ['영상에 남은 소리나 촬영·편집 정보'];
  let parts;
  try {
    parts = [...videoPartsOf(bytes)];
  } catch {
    return extra;
  }
  if (!parts.every(({ name }) => videoParts.test(name))) return extra;
  const at = (part) => parts.findIndex(({ name }) => name === part);
  return [
    ...(parts[at('stsd')]?.body.toString('latin1', 12, 16) === 'avc1' ? [] : ['H.264가 아닌 영상']),
    // moov를 읽어야 재생이 시작된다. 뒤에 있으면 파일의 끝까지 받아야 할 수 있다.
    ...(at('moov') < at('mdat') ? [] : ['재생 정보(moov)가 뒤에 있는 영상']),
  ];
}

function hasOnlyPicture(type, bytes) {
  try {
    for (const part of partsOf(type, bytes)) if (!pictureParts.test(part)) return false;
    return true;
  } catch {
    return false;
  }
}

/** 파일 하나의 형식과 내용을 검사한다. */
export function checkBytes(name, bytes, options) {
  const type = extname(name).slice(1).toLowerCase();
  const limit = type === 'mp4' ? MAX_VIDEO_MB : MAX_MB;
  const found = bytes.length > limit * 1024 * 1024 ? [{ rule: `${limit}MB를 넘는 파일` }] : [];
  if (textFiles.test(name)) {
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {}
    if (text === undefined || text.includes('\0')) return [...found, { rule: '글자로 읽을 수 없는 내용' }];
    return [...found, ...findLeaks(text, { ...options, file: true })];
  }
  if (!signatures[type]) return [...found, { rule: '허용하지 않는 형식' }];
  if (!signatures[type].test(bytes.toString('latin1', 0, 16))) return [...found, { rule: '확장자와 다른 내용' }];
  if (type === 'mp4') found.push(...videoRules(bytes).map((rule) => ({ rule })));
  else if (type !== 'woff2' && !hasOnlyPicture(type, bytes)) found.push({ rule: '이미지에 남은 촬영·편집 정보' });
  return found;
}

/** 이름에 문제가 있으면 이름도 보이지 않는다. */
export const safeName = (name, options) => (/\p{Cc}/u.test(name) || findLeaks(name, options).length ? HIDDEN : name);

/** 이름과 내용을 함께 검사해 출력할 문장으로 돌려준다. bytes가 없으면 보통 파일이 아니다. */
function report(name, bytes, options) {
  const shown = safeName(name, options);
  return [
    ...findLeaks(name, options).map(({ rule }) => `${shown}  이름에 ${rule}`),
    ...(/\p{Cc}/u.test(name) ? [`${shown}  이름에 제어 문자`] : []),
    ...(bytes ? checkBytes(name, bytes, options) : [{ rule: '심볼릭 링크나 서브모듈' }]).map(({ line, rule }) => `${shown}${line ? `:${line}` : ''}  ${rule}`),
  ];
}

export function checkFiles(paths, base, options) {
  return paths.flatMap((path) => report(relative(base, path).split(sep).join('/'), lstatSync(path).isFile() ? readFileSync(path) : null, options)).sort();
}

const git = (cwd, args, extra) => execFileSync('git', ['--no-replace-objects', ...args], { cwd, maxBuffer: 1 << 30, ...extra });
const linesOf = (output) => output.toString().split('\n').filter(Boolean);

/** 커밋이나 태그의 머리글과 메시지를 검사한다. 작성자 이메일은 저장소 주인이 공개를 허락해 보지 않는다. */
function checkMessage(text, options) {
  const people = /^((?:author|committer|tagger) .*)<.*>.*$/gm;
  const rest = text.replace(/^gpgsig.*\n(?: .*\n)*/gm, '').replace(people, '$1');
  return findLeaks(rest, options).map(({ rule }) => rule);
}

/** 폴더 객체에 적힌 이름을 하나씩 읽는다. */
function* entriesOf(tree) {
  for (let at = 0; at < tree.length; ) {
    const space = tree.indexOf(' ', at);
    const end = tree.indexOf(0, space);
    yield { mode: tree.toString('latin1', at, space), name: tree.toString('utf8', space + 1, end), hash: tree.toString('hex', end + 1, end + 21) };
    at = end + 21;
  }
}

/** 이력에서 닿을 수 있는 모든 객체를 검사한다. 지운 파일과 병합 커밋도 들어간다. all이면 모든 브랜치와 태그를, 아니면 지금 브랜치만 본다. */
export function checkHistory(repo, options, { all = true } = {}) {
  if (git(repo, ['rev-parse', '--is-shallow-repository']).toString().trim() === 'true') return ['이력이 잘려 있어 다 볼 수 없습니다. git fetch --unshallow 뒤에 다시 하십시오.'];
  const problems = new Set();
  for (const line of all ? linesOf(git(repo, ['for-each-ref', '--format=%(objectname:short) %(refname)'])) : []) {
    const [hash, ref] = line.split(' ');
    for (const { rule } of findLeaks(ref, options)) problems.add(`${hash}에 붙은 브랜치나 태그의 이름  ${rule}`);
  }

  // stash는 올라가지 않으므로 뺀다.
  const objects = linesOf(git(repo, ['rev-list', '--objects', ...(all ? ['--exclude=refs/stash', '--all'] : ['HEAD'])])).map((line) => [line.slice(0, 40), line.slice(41)]);
  const contents = git(repo, ['cat-file', '--batch'], { input: objects.map(([hash]) => hash).join('\n') });
  const blobs = new Map();
  const files = new Map();
  let at = 0;
  for (const [hash, path] of objects) {
    const start = contents.indexOf('\n', at) + 1;
    const [, type, size] = contents.toString('latin1', at, start - 1).split(' ');
    const body = contents.subarray(start, start + Number(size));
    at = start + Number(size) + 1;
    if (type === 'blob') blobs.set(hash, body);
    else if (type === 'tree') {
      for (const entry of entriesOf(body)) files.set(`${entry.mode} ${entry.hash} ${path}/${entry.name}`, { ...entry, name: path ? `${path}/${entry.name}` : entry.name });
    } else {
      for (const rule of checkMessage(body.toString(), options)) problems.add(`${type === 'tag' ? '태그' : '커밋'} ${hash.slice(0, 7)}  ${rule}`);
    }
  }
  const placed = new Set([...files.values()].map(({ hash }) => hash));
  for (const hash of blobs.keys()) if (!placed.has(hash)) problems.add(`이력의 ${hash.slice(0, 7)}  태그가 파일을 바로 가리킴`);
  for (const { mode, name, hash } of files.values()) {
    const folder = mode === '40000';
    const found = folder ? findLeaks(name, options).map(({ rule }) => `${HIDDEN}  이름에 ${rule}`) : report(name, mode.startsWith('100') ? blobs.get(hash) : null, options);
    for (const line of found) problems.add(`이력의 ${hash.slice(0, 7)} ${line}`);
  }
  return [...problems];
}

/** 폴더 안의 파일을 모두 돌려준다. 링크는 따라가지 않고 링크 자체를 돌려준다. */
export function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]));
}

/** 비공개 용어와 이 저장소의 주소를 읽는다. */
export function loadOptions(root) {
  const local = join(root, '.private-terms');
  const terms = parseTerms(process.env.PRIVATE_TERMS || (existsSync(local) ? readFileSync(local, 'utf8') : ''));
  const address = process.env.GITHUB_REPOSITORY || git(root, ['remote', 'get-url', 'origin']).toString().trim().replace(/\.git$/, '');
  const [owner, repo] = address.split(/[/:]/).slice(-2);
  return { terms, owner, repo };
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const { values: args } = parseArgs({ options: { dist: { type: 'boolean' }, history: { type: 'boolean' }, all: { type: 'boolean' }, 'require-terms': { type: 'boolean' } } });
  const options = loadOptions(root);
  const base = args.dist ? join(root, 'dist') : root;
  const paths = args.dist
    ? walk(base)
    : git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']).toString().split('\0').filter(Boolean).map((name) => join(root, name)).filter((path) => lstatSync(path, { throwIfNoEntry: false }));
  const problems = checkFiles(paths, base, options);
  if (args.history) problems.push(...checkHistory(root, options, { all: Boolean(args.all) }));
  for (const [name, label] of Object.entries({ PR_TITLE: 'PR 제목', PR_BODY: 'PR 본문', PR_BRANCH: 'PR 브랜치 이름' })) {
    for (const { line, rule } of findLeaks(process.env[name] ?? '', options)) problems.push(`${label}:${line}  ${rule}`);
  }
  if (!options.terms.length) {
    const message = '비공개 용어 목록이 없어 일반 규칙만 검사했습니다.';
    if (args['require-terms']) problems.push(`${message} PRIVATE_TERMS 시크릿이나 .private-terms 파일이 필요합니다.`);
    else console.warn(process.env.GITHUB_ACTIONS ? `::warning::${message}` : message);
  }
  if (!problems.length) return console.log(`파일 ${paths.length}개에서 문제를 찾지 못했습니다. 비공개 용어 ${options.terms.length}개 확인.`);
  if (args.history) problems.push('', '이력에서 걸린 파일이 든 커밋은 git log --all --find-object=<번호>로 찾습니다.');
  throw new Error(problems.join('\n'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
