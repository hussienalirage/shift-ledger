const add = document.querySelector('#add');
const filter = document.querySelector('#filter');
const shifts = document.querySelector('#shifts');
const status = document.querySelector('#status');
const currency = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
let refreshId = 0;

function localDate() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

async function request(path, options) {
  const response = await fetch(path, options);
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function refresh(message = '') {
  const requestId = ++refreshId;
  const query = new URLSearchParams();
  for (const [name, value] of new FormData(filter)) {
    if (value) query.set(name, value);
  }

  try {
    const data = await request('/api/shifts?' + query);
    if (requestId !== refreshId) return;
    document.querySelector('#hours').textContent = (data.minutes / 60).toFixed(2);
    document.querySelector('#gross').textContent = currency.format(data.grossCents / 100);
    const rows = data.shifts.map(shift => {
      const row = document.createElement('tr');
      for (const value of [shift.day, (shift.minutes / 60).toFixed(2), currency.format(shift.rate_cents / 100), shift.note]) {
        row.insertCell().textContent = value;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = 'Delete';
      button.setAttribute('aria-label', 'Delete shift on ' + shift.day);
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await request('/api/shifts/' + shift.id, { method: 'DELETE' });
          await refresh('Shift deleted.');
        } catch (error) {
          status.textContent = error.message;
          button.disabled = false;
        }
      });
      row.insertCell().append(button);
      return row;
    });
    shifts.replaceChildren(...rows);
    status.textContent = message || (rows.length ? '' : 'No shifts in this date range.');
  } catch (error) {
    if (requestId === refreshId) status.textContent = error.message;
  }
}

add.elements.day.value = localDate();
add.addEventListener('submit', async event => {
  event.preventDefault();
  const button = add.querySelector('button');
  button.disabled = true;
  try {
    const fields = new FormData(add);
    await request('/api/shifts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        day: fields.get('day'),
        minutes: Number(fields.get('minutes')),
        rateCents: Math.round(Number(fields.get('rate')) * 100),
        note: fields.get('note'),
      }),
    });
    add.elements.minutes.value = '';
    add.elements.note.value = '';
    await refresh('Shift added.');
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
filter.addEventListener('submit', event => {
  event.preventDefault();
  refresh();
});
document.querySelector('#clear').addEventListener('click', () => {
  filter.reset();
  refresh();
});
refresh();
