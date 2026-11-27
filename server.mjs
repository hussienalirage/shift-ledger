import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
]);

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

export function createApp(filename = './data/shifts.sqlite') {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(
    'CREATE TABLE IF NOT EXISTS shifts (' +
    'id INTEGER PRIMARY KEY, day TEXT NOT NULL, minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 1440), ' +
    'rate_cents INTEGER NOT NULL CHECK(rate_cents BETWEEN 1 AND 100000), note TEXT NOT NULL)'
  );
  const list = db.prepare('SELECT * FROM shifts WHERE day BETWEEN ? AND ? ORDER BY day DESC, id DESC');
  const insert = db.prepare('INSERT INTO shifts (day, minutes, rate_cents, note) VALUES (?, ?, ?, ?)');
  const remove = db.prepare('DELETE FROM shifts WHERE id = ?');

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && assets.has(url.pathname)) {
        const [file, type] = assets.get(url.pathname);
        res.writeHead(200, { 'Content-Type': type });
        return res.end(readFileSync(new URL('./' + file, import.meta.url)));
      }

      if (url.pathname === '/api/shifts' && req.method === 'GET') {
        const from = url.searchParams.get('from') ?? '0001-01-01';
        const to = url.searchParams.get('to') ?? '9999-12-31';
        if (!validDate(from) || !validDate(to) || from > to) {
          return send(res, 400, { error: 'Enter a valid date range.' });
        }
        const shifts = list.all(from, to);
        const minutes = shifts.reduce((sum, shift) => sum + shift.minutes, 0);
        const grossCents = shifts.reduce(
          (sum, shift) => sum + Math.round(shift.minutes * shift.rate_cents / 60), 0
        );
        return send(res, 200, { shifts, minutes, grossCents });
      }

      if (url.pathname === '/api/shifts' && req.method === 'POST') {
        if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
          return send(res, 415, { error: 'Expected application/json.' });
        }
        let body = '';
        for await (const chunk of req.setEncoding('utf8')) {
          body += chunk;
          if (Buffer.byteLength(body) > 4096) {
            return send(res, 413, { error: 'Shift data is too large.' });
          }
        }
        let shift;
        try {
          shift = JSON.parse(body);
        } catch {
          return send(res, 400, { error: 'Invalid JSON.' });
        }
        const { day, minutes, rateCents, note = '' } = shift ?? {};
        if (!validDate(day) || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440 ||
            !Number.isInteger(rateCents) || rateCents < 1 || rateCents > 100000 ||
            typeof note !== 'string' || note.length > 120) {
          return send(res, 400, { error: 'Check the date, minutes, hourly rate and note.' });
        }
        const { lastInsertRowid } = insert.run(day, minutes, rateCents, note.trim());
        return send(res, 201, { id: lastInsertRowid });
      }

      const id = url.pathname.match(/^\/api\/shifts\/([1-9]\d*)$/)?.[1];
      if (req.method === 'DELETE' && id && Number.isSafeInteger(Number(id))) {
        const { changes } = remove.run(Number(id));
        if (!changes) return send(res, 404, { error: 'Shift not found.' });
        res.writeHead(204);
        return res.end();
      }
      return send(res, 404, { error: 'Not found.' });
    } catch (error) {
      console.error(error.message);
      if (!res.headersSent) send(res, 500, { error: 'Something went wrong.' });
      else res.end();
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(3000, '127.0.0.1', () => console.log('http://127.0.0.1:3000'));
}
