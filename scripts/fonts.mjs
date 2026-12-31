// 사이트에 실제로 쓰인 글자만 골라 웹폰트를 만든다. 글을 추가하면 다음 빌드에서 자동으로 다시 계산한다.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import subsetFont from 'subset-font';

const root = new URL('..', import.meta.url).pathname;
const plex = 'node_modules/@ibm/plex-sans-kr/fonts/complete/woff2/hinted';
const fonts = [
  { from: 'fonts/ModelCitizenRoad.woff2', to: 'road.woff2', family: 'Model Citizen Road', style: 'Regular' },
  { from: `${plex}/IBMPlexSansKR-Regular.woff2`, to: 'text-400.woff2', family: 'MC Text', style: 'Regular' },
  { from: `${plex}/IBMPlexSansKR-SemiBold.woff2`, to: 'text-600.woff2', family: 'MC Text', style: 'SemiBold' },
];

/**
 * 글꼴 안의 이름을 바꾼다. OFL은 고친 글꼴에 원래의 예약 이름을 쓰지 못하게 하고, 저작권과 라이선스 표시는 남기게 한다.
 * 저작권(0), 라이선스(13), 라이선스 주소(14)만 원본에서 옮긴다.
 */
function rename(sfnt, family, style) {
  const count = sfnt.readUInt16BE(4);
  const tables = Array.from({ length: count }, (_, i) => {
    const at = 12 + i * 16;
    const start = sfnt.readUInt32BE(at + 8);
    return { tag: sfnt.toString('latin1', at, at + 4), sum: sfnt.readUInt32BE(at + 4), data: sfnt.subarray(start, start + sfnt.readUInt32BE(at + 12)) };
  });
  const name = tables.find(({ tag }) => tag === 'name');
  const names = new Map();
  for (let i = 0; i < name.data.readUInt16BE(2); i++) {
    const [platform, , , id, length, offset] = Array.from({ length: 6 }, (_, n) => name.data.readUInt16BE(6 + i * 12 + n * 2));
    const start = name.data.readUInt16BE(4) + offset;
    if (platform === 3 && [0, 13, 14].includes(id)) names.set(id, Buffer.from(name.data.subarray(start, start + length)));
  }
  if (names.size < 3) throw new Error(`${family}: 저작권과 라이선스 표시를 찾지 못했습니다.`);
  const full = `${family} ${style}`;
  for (const [id, text] of [[1, family], [2, style], [3, full], [4, full], [6, full.replaceAll(' ', '')]]) names.set(id, Buffer.from(text, 'utf16le').swap16());

  const entries = [...names].sort(([a], [b]) => a - b);
  const head = Buffer.alloc(6 + entries.length * 12);
  head.writeUInt16BE(entries.length, 2);
  head.writeUInt16BE(head.length, 4);
  let offset = 0;
  entries.forEach(([id, text], i) => {
    [3, 1, 0x409, id, text.length, offset].forEach((value, n) => head.writeUInt16BE(value, 6 + i * 12 + n * 2));
    offset += text.length;
  });
  name.data = Buffer.concat([head, ...entries.map(([, text]) => text)]);
  const padded = Buffer.concat([name.data, Buffer.alloc(3)]);
  name.sum = 0;
  for (let at = 0; at < name.data.length; at += 4) name.sum = (name.sum + padded.readUInt32BE(at)) >>> 0;

  const directory = Buffer.from(sfnt.subarray(0, 12 + count * 16));
  const body = [];
  let at = directory.length;
  tables.forEach(({ sum, data }, i) => {
    directory.writeUInt32BE(sum, 12 + i * 16 + 4);
    directory.writeUInt32BE(at, 12 + i * 16 + 8);
    directory.writeUInt32BE(data.length, 12 + i * 16 + 12);
    const space = -data.length & 3;
    body.push(data, Buffer.alloc(space));
    at += data.length + space;
  });
  return Buffer.concat([directory, ...body]);
}

const textual = /\.(astro|mdx?|ts|json|ya?ml)$/;
const characters = new Set();
for (let code = 0x20; code < 0x7f; code++) characters.add(String.fromCharCode(code));
for (const char of '·–—‘’“”…×→←↑↓©°™') characters.add(char);

for (const entry of await readdir(join(root, 'src'), { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !textual.test(entry.name)) continue;
  for (const char of await readFile(join(entry.parentPath, entry.name), 'utf8')) characters.add(char);
}
for (const char of await readFile(join(root, 'site.config.ts'), 'utf8')) characters.add(char);

const text = [...characters].filter((char) => char >= ' ').sort().join('');
await mkdir(join(root, 'src/assets/fonts'), { recursive: true });
for (const { from, to, family, style } of fonts) {
  const keep = { preserveNameIds: [13, 14] };
  const small = await subsetFont(await readFile(join(root, from)), text, { ...keep, targetFormat: 'sfnt' });
  const subset = await subsetFont(rename(small, family, style), text, { ...keep, targetFormat: 'woff2' });
  await writeFile(join(root, 'src/assets/fonts', to), subset);
  console.log(`${to} ${(subset.length / 1024).toFixed(0)}KB (${characters.size}자)`);
}
