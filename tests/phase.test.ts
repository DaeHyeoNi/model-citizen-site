import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolvePhase, type SiteConfig } from '../src/lib/phase.ts';

const steam = 'https://store.example.com/app/1';
const config = (change: Partial<SiteConfig> = {}): SiteConfig => ({
  phase: 'development',
  url: 'https://example.com',
  base: '/',
  indexable: false,
  developer: null,
  release: { date: null, platforms: ['Windows PC'], demoUrl: null, ageRating: null },
  trailer: null,
  stores: {},
  channels: {},
  support: { url: null, pressEmail: null },
  ...change,
});
const none = { trailer: false, patchNotes: false };
const ids = (change: Partial<SiteConfig>, available = none) => resolvePhase(config(change), available).cta.map(({ id }) => id);

test('개발 초기에는 개발일지와 화면만 권한다', () => {
  const view = resolvePhase(config(), none);
  assert.deepEqual(view.cta.map(({ id }) => id), ['devlog', 'media']);
  assert.equal(view.menu[0], 'devlog');
  assert.equal(view.menu.includes('news'), false);
  assert.equal(view.workInProgress, true);
});

test('스토어 주소가 있어도 출시 준비 전에는 위시리스트를 내지 않는다', () => {
  assert.deepEqual(ids({ stores: { steam } }), ['devlog', 'media']);
  assert.deepEqual(ids({ phase: 'prelaunch', stores: { steam } }), ['wishlist', 'devlog']);
});

test('주소가 없으면 단계와 상관없이 구매 단추가 없다', () => {
  assert.deepEqual(ids({ phase: 'launched' }), ['media']);
  assert.deepEqual(ids({ phase: 'launched', stores: { steam } }), ['buy', 'media']);
});

test('소식 메뉴는 출시 뒤에 개발일지와 나뉜다', () => {
  const { menu } = resolvePhase(config({ phase: 'launched' }), none);
  assert.equal(menu.includes('news') && menu.includes('devlog'), true);
});

test('출시 뒤에는 패치 노트가 있을 때만 앞세운다', () => {
  assert.deepEqual(ids({ phase: 'live', stores: { steam } }, { trailer: false, patchNotes: true }), ['buy', 'patch']);
  assert.deepEqual(ids({ phase: 'live', stores: { steam } }), ['buy', 'media']);
});

test('출시일은 출시 준비 단계부터 보인다', () => {
  const release = { date: { ko: '봄', en: 'Spring' }, platforms: [], demoUrl: null, ageRating: null };
  assert.equal(resolvePhase(config({ release }), none).releaseDate, null);
  assert.deepEqual(resolvePhase(config({ release, phase: 'prelaunch' }), none).releaseDate, release.date);
});

test('트레일러와 모든 스토어는 단추 수와 상관없이 첫 화면에 남는다', () => {
  const release = { date: null, platforms: [], demoUrl: 'https://example.com/demo', ageRating: null };
  const stores = { steam, stove: 'https://store.example.com/app/2' };
  const { cta } = resolvePhase(config({ phase: 'launched', stores, release }), { trailer: true, patchNotes: false });
  assert.deepEqual(cta.map(({ id, store }) => [id, store]), [['buy', 'Steam'], ['buy', 'STOVE'], ['trailer', undefined], ['demo', undefined]]);
  assert.deepEqual(ids({ phase: 'live', stores: { steam }, release }, { trailer: true, patchNotes: true }), ['buy', 'patch', 'trailer']);
});

test('고객 지원 메뉴는 출시 뒤 주소가 있을 때만 보인다', () => {
  const support = { url: 'https://example.com/help', pressEmail: null };
  assert.equal(resolvePhase(config({ support }), none).menu.includes('support'), false);
  assert.equal(resolvePhase(config({ support, phase: 'live' }), none).menu.includes('support'), true);
});
