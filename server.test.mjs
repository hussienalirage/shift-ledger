import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './server.mjs';

function request(server, method, url, body) {
  const req = Readable.from(body === undefined ? [] : [JSON.stringify(body)]);
  Object.assign(req, { method, url, headers: { 'content-type': 'application/json' } });
  return new Promise(resolve => {
    server.emit('request', req, {
      writeHead(status) { this.status = status; },
      end(content) {
        resolve({ status: this.status, body: content?.toString() });
      },
    });
  });
}

test('adds, filters and deletes persisted shifts and sums rounded cents', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'shift-ledger-'));
  const filename = join(directory, 'data.sqlite');
  let server = createApp(filename);

  try {
    assert.match((await request(server, 'GET', '/')).body, /Shift Ledger/);
    const invalid = await request(server, 'POST', '/api/shifts', {
      day: '2026-02-30', minutes: 90, rateCents: 1795,
    });
    assert.equal(invalid.status, 400);
    const inserted = await request(server, 'POST', '/api/shifts', {
      day: '2026-03-03', minutes: 90, rateCents: 1795,
    });
    assert.equal(inserted.status, 201);
    const { id } = JSON.parse(inserted.body);
    const aprilShift = await request(server, 'POST', '/api/shifts', {
      day: '2026-04-01', minutes: 120, rateCents: 2000,
    });
    assert.equal(aprilShift.status, 201);
    server.emit('close');
    server = createApp(filename);
    const range = '/api/shifts?from=2026-03-01&to=2026-03-31';
    const { shifts, minutes, grossCents } = JSON.parse((await request(server, 'GET', range)).body);
    assert.equal(shifts.length, 1);
    assert.equal(minutes, 90);
    assert.equal(grossCents, 2693);
    assert.equal((await request(server, 'DELETE', '/api/shifts/' + id)).status, 204);
    assert.equal(JSON.parse((await request(server, 'GET', range)).body).shifts.length, 0);
  } finally {
    server.emit('close');
    await rm(directory, { recursive: true, force: true });
  }
});
