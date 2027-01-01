import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { videoPartsOf } from '../scripts/leak-check.mjs';
import { hourAt } from '../src/lib/clock.ts';

/** mvhd에 적힌 영상의 길이(초). 판이 1이면 시각과 길이를 8바이트로 적는다. */
function secondsOf(bytes) {
  const { body } = [...videoPartsOf(bytes)].find(({ name }) => name === 'mvhd');
  return body[0] === 1 ? Number(body.readBigUInt64BE(24)) / body.readUInt32BE(20) : body.readUInt32BE(16) / body.readUInt32BE(12);
}

/** 영상 자료의 clock에 적은 마지막 점의 초. 점은 [초, 시각]으로 적는다. */
function lastSecondOf(source) {
  const clock = source.split(/^clock:/m)[1].split(/^\w/m)[0];
  return Number([...clock.matchAll(/\[\s*([\d.]+)\s*,/g)].at(-1)[1]);
}

test('시각 글자는 시간표를 직선으로 이어 정각으로 내린다', () => {
  const clock = [[0, 17], [2, 18.5], [6, 20], [11, 25], [13, 29], [16, 31]];
  const at = (second) => hourAt(clock, second);
  assert.deepEqual([0, 1, 2, 5.9, 6, 8, 10, 11, 12, 13, 15, 16].map(at), [17, 17, 18, 19, 20, 22, 0, 1, 3, 5, 6, 7]);
  // 영상의 처음과 끝을 벗어난 초는 첫 시각과 마지막 시각이다.
  assert.deepEqual([at(-1), at(20)], [17, 7]);
  // 계산의 끝자리 오차가 있어도 정각이다.
  assert.equal(hourAt([[0, 0], [0.3, 3]], 0.1), 1);
});

const root = new URL('../src/', import.meta.url);
const folder = new URL('content/timelapses/', root);
const ids = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.yaml')).map((name) => name.slice(0, -5)) : [];

for (const id of ids) {
  test(`${id}: 영상의 길이가 시간표의 마지막 초와 같다`, () => {
    const end = lastSecondOf(readFileSync(new URL(`${id}.yaml`, folder), 'utf8'));
    for (const name of [id, `${id}-small`]) {
      const seconds = secondsOf(readFileSync(new URL(`assets/video/${name}.mp4`, root)));
      assert.ok(Math.abs(seconds - end) < 0.05, `${name}.mp4는 ${seconds}초인데 시간표는 ${end}초에 끝난다.`);
    }
  });
}
