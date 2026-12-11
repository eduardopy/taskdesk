// A new place's id comes from its name: names in any script get their own id, accents stay part of the word, and the
// same name is still refused as taken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-places-'));
process.env.TASKDESK_DATA = path.join(dir, 'data');
process.env.HOME = dir;
const { listPlaces, removePlace, savePlace } = await import('./places.ts');

const add = (name: string, n: number) => savePlace({ name, ssh: `user@192.0.2.${n}` });
const clear = () => { for (const p of listPlaces()) if (p.id !== 'mac') removePlace(p.id); };

test('names without Latin letters each get their own id', () => {
  clear();
  const ids = ['Сервер', 'Офис', '東京', 'サーバー', 'Γραφείο', 'অফিস'].map((name, i) => add(name, i + 10).id);
  for (const id of ids) assert.match(id, /^place-[0-9a-f]{8}$/);
  assert.equal(new Set(ids).size, ids.length, ids.join(' '));
  assert.deepEqual(listPlaces().filter((p) => p.id !== 'mac').map((p) => p.name), ['Сервер', 'Офис', '東京', 'サーバー', 'Γραφείο', 'অফিস']);
});

test('the same name is still taken, in any script', () => {
  clear();
  add('Сервер', 10);
  assert.throws(() => add('Сервер', 11), /already there/);
  add('Build box', 12);
  assert.throws(() => add('build box', 13), /already there/);
});

test('accents stay part of the word; plain names keep their id', () => {
  clear();
  assert.equal(add('Büro Server', 10).id, 'buro-server');
  assert.equal(add('Straße 5', 11).id, 'strasse-5');
  assert.equal(add('Linux box (home)', 12).id, 'linux-box-home');
  assert.equal(add('A very long name for a build machine in the office', 13).id, 'a-very-long-name-for-a-build-m');
});
