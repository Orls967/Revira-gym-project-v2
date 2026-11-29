import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.QA95_PLAYWRIGHT || 'playwright-core');
const root = fileURLToPath(new URL('..', import.meta.url));
const fixedTime = new Date('2026-11-30T01:59:00Z');
const classRecord = (id, active = true) => ({
  id, name: 'Kelas ' + id, min_participants: 5, is_active: active,
});
const instructorRecord = (id, active = true) => ({
  id, name: 'Instruktur ' + id, is_active: active,
});
const schedule = (id, values = {}) => ({
  id, class_id: 1, class_name: 'Sesi ' + id,
  instructor_id: 1, instructor_name: 'Instruktur 1',
  schedule_date: '2026-11-30', start_time: '10:00', end_time: '11:00',
  status: 'scheduled', participants_count: 3, min_participants: 5, cancel_reason: null,
  ...values,
});
const cancelled = (row) => ({
  ...row, status: 'cancelled', participants_count: 0, cancel_reason: 'QA pembatalan',
});
const result = (row, count) => ({ data: cancelled(row), meta: { cancelled_bookings_count: count } });
const list = (data, page = 1, last = 1) => ({
  data, meta: { current_page: page, last_page: last, per_page: 100, total: data.length },
});
const btn = (scope, name) => scope.getByRole('button', { name, exact: true });
const row = (page, name) => page.getByRole('row').filter({ has: page.getByText(name, { exact: true }) });
const reason = (page) => page.getByLabel('Alasan Pembatalan');
const confirm = (page) => btn(page, 'Konfirmasi Batal');
const submitEvents = (page, count) => reason(page).locator('..').locator('..').evaluate((form, n) => {
  for (let i = 0; i < n; i += 1) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}, count);
const show = (page, text) => page.getByText(text).first().waitFor();
const gate = () => Promise.withResolvers();

let server;
let browser;
let site;

before(async () => {
  process.env.VITE_API_URL = '/api/v1';
  server = await createServer({ root, server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  site = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({ executablePath: process.env.QA95_BROWSER });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function setup(t, rows, overrides = {}, timezoneId = 'UTC', time = fixedTime) {
  const context = await browser.newContext({ timezoneId });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.clock.install({ time });
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'synthetic-transport-test');
    localStorage.setItem('auth_user', JSON.stringify({ id: 1, name: 'QA', role: 'admin' }));
  });
  const requests = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname.replace('/api/v1', '');
    const entry = { path, method, page: Number(url.searchParams.get('page') || 1) };
    if (method === 'PATCH' || method === 'PUT') entry.body = request.postDataJSON();
    requests.push(entry);
    const json = (data, status = 200) => route.fulfill({ json: data, status });
    if (overrides[path]) return overrides[path]({ entry, json, route });
    if (path === '/admin/classes') return json(list([classRecord(1)]));
    if (path === '/admin/instructors') return json(list([instructorRecord(1)]));
    if (path === '/admin/class-schedules') return json(list(rows));
    return json({ message: 'Unexpected fixture path' }, 404);
  });
  await page.goto(site + '/kelas');
  if (rows.length) await row(page, rows[0].class_name).waitFor();
  return { page, requests };
}

async function open(page, id, value = '  QA pembatalan  ') {
  await btn(row(page, 'Sesi ' + id), 'Batal').click();
  await reason(page).fill(value);
}

for (const zone of ['UTC', 'Asia/Makassar']) {
  test('R1/R6 eligibility, badge dan Edit pada batas WITA di ' + zone, async (t) => {
    const { page, requests } = await setup(t, [
      schedule(1), schedule(2, { participants_count: 0 }),
      schedule(3, { participants_count: 5 }), schedule(4, { participants_count: 8 }),
      schedule(5, { start_time: '09:58' }),
      schedule(6, { schedule_date: '2026-11-29' }),
      schedule(7, { schedule_date: '2026-12-01' }),
      schedule(8, { schedule_date: '2026-11-31' }),
      schedule(9, { start_time: '10:00+08:00' }),
      schedule(10, { status: 'ongoing' }),
      schedule(11, { status: 'completed' }),
      schedule(12, { status: 'cancelled' }),
    ], {}, zone);
    for (const id of [1, 2, 3, 4, 7]) assert.equal(await btn(row(page, 'Sesi ' + id), 'Batal').count(), 1);
    for (const id of [5, 6, 8, 9, 10, 11, 12]) assert.equal(await btn(row(page, 'Sesi ' + id), 'Batal').count(), 0);
    for (const id of [1, 2, 5]) assert.equal(await row(page, 'Sesi ' + id).getByText('Kurang peserta', { exact: true }).count(), 1);
    for (const id of [3, 4, 10, 11, 12]) assert.equal(await row(page, 'Sesi ' + id).getByText('Kurang peserta', { exact: true }).count(), 0);
    await btn(row(page, 'Sesi 5'), 'Edit').waitFor({ state: 'visible' });
    for (const id of [10, 11, 12]) assert.equal(await btn(row(page, 'Sesi ' + id), 'Edit').count(), 0);
    await open(page, 1);
    await page.clock.runFor(60000);
    await show(page, 'Sesi sudah dimulai atau tidak memenuhi syarat pembatalan.');
    assert.equal(await confirm(page).isDisabled(), true);
    await submitEvents(page, 1);
    await btn(page, 'Kembali').click();
    assert.equal(await btn(row(page, 'Sesi 1'), 'Batal').count(), 0);
    assert.equal(requests.filter((r) => r.method === 'PATCH').length, 0);
  });
}

test('R1 rollover WITA dan event guard saat timer belum berjalan', async (t) => {
  const { page, requests } = await setup(t, [
    schedule(1, { schedule_date: '2026-12-01', start_time: '00:00' }),
    schedule(2, { schedule_date: '2026-12-01', start_time: '00:01' }),
  ], {}, 'UTC', new Date('2026-11-30T15:59:30Z'));
  await open(page, 1);
  await page.clock.setSystemTime(new Date('2026-11-30T16:00:00Z'));
  await submitEvents(page, 1);
  await show(page, 'Sesi sudah dimulai atau tidak memenuhi syarat pembatalan.');
  await btn(page, 'Kembali').click();
  await page.clock.setSystemTime(new Date('2026-11-30T16:01:00Z'));
  await btn(row(page, 'Sesi 2'), 'Batal').evaluate((button) => button.click());
  await btn(row(page, 'Sesi 2'), 'Batal').waitFor({ state: 'detached' });
  assert.equal(await reason(page).count(), 0);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(requests.filter((r) => r.method === 'PATCH').length, 0);
});

test('R1/R4 422 status merekonsiliasi target, pesan asli tetap tampil', async (t) => {
  const original = schedule(1);
  const { page, requests } = await setup(t, [original], {
    '/admin/class-schedules/1/status': ({ json }) => json({ errors: { status: ['Pesan status dari server.'] } }, 422),
    '/admin/class-schedules/1': ({ json }) => json({ data: { ...original, status: 'ongoing' } }),
  });
  await open(page, 1);
  await confirm(page).click();
  await show(page, 'Pesan status dari server.');
  await page.waitForFunction(() => ![...document.querySelectorAll('button')].some((b) => b.textContent === 'Memeriksa status...'));
  assert.equal(await confirm(page).isDisabled(), true);
  await submitEvents(page, 1);
  assert.equal(requests.filter((r) => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter((r) => r.path.endsWith('/1')).length, 1);
  assert.equal(await page.getByText(/berhasil dibatalkan/).count(), 0);
});

test('R4 alasan whitespace, ASCII/Unicode 255–256 dan field error asli', async (t) => {
  const { page, requests } = await setup(t, [schedule(1)], {
    '/admin/class-schedules/1/status': ({ json }) => json({ errors: { cancel_reason: ['Pesan alasan dari server.'] } }, 422),
  });
  await open(page, 1, '   ');
  assert.equal(await confirm(page).isDisabled(), true);
  await submitEvents(page, 1);
  await show(page, 'Alasan pembatalan wajib diisi.');
  for (const char of ['a', '\u{1F3CB}']) {
    await reason(page).fill(' ' + char.repeat(256) + ' ');
    assert.equal(await confirm(page).isDisabled(), true);
    await reason(page).fill(' ' + char.repeat(255) + ' ');
    assert.equal(await confirm(page).isEnabled(), true);
    await confirm(page).click();
    await show(page, 'Pesan alasan dari server.');
    assert.equal(await reason(page).getAttribute('aria-invalid'), 'true');
    const id = await reason(page).getAttribute('aria-describedby');
    assert.equal(await page.locator('#' + id).textContent(), 'Pesan alasan dari server.');
    assert.equal(requests.at(-1).body.cancel_reason, char.repeat(255));
  }
  assert.equal(requests.filter((r) => r.method === 'PATCH').length, 2);
});

for (const [label, count] of [
  ['actual 4', 4], ['zero', 0], ['missing', undefined], ['null', null], ['string', '3'],
  ['NaN serialized as null', NaN], ['negative', -1], ['fraction', 2.5], ['unsafe integer', 2 ** 53],
]) {
  test('R3 response count ' + label + ' dan refresh gagal setelah sukses', async (t) => {
    const item = schedule(1);
    let mutated = false;
    const { page, requests } = await setup(t, [item], {
      '/admin/class-schedules': ({ json }) => mutated
        ? json({ message: 'Daftar gagal dimuat.' }, 500) : json(list([item])),
      '/admin/class-schedules/1/status': ({ json }) => {
        mutated = true;
        return json(result(item, count));
      },
    });
    await open(page, 1);
    await show(page, 'Perkiraan dampak saat dialog dibuka');
    await show(page, '3 booking member');
    await confirm(page).click();
    const impact = Number.isSafeInteger(count) && count >= 0
      ? count + ' booking member ikut dibatalkan.' : 'Jumlah booking yang dibatalkan tidak tersedia.';
    await show(page, 'Jadwal "Sesi 1" berhasil dibatalkan. ' + impact);
    await show(page, 'Daftar gagal dimuat.');
    assert.deepEqual(requests.find((r) => r.method === 'PATCH').body, {
      status: 'cancelled', cancel_reason: 'QA pembatalan',
    });
  });
}

for (const observation of ['cancelled', 'scheduled', 'completed', 'unavailable', 'malformed-200']) {
  test('R2 rekonsiliasi outcome ' + observation, async (t) => {
    const target = schedule(1);
    const detailGate = gate();
    let details = 0;
    let patches = 0;
    const { page, requests } = await setup(t, [target], {
      '/admin/class-schedules/1/status': ({ json, route }) => {
        patches += 1;
        if (patches > 1) return json(result(target, 3));
        return observation === 'malformed-200' ? json({ data: { id: 9 } }) : route.abort('failed');
      },
      '/admin/class-schedules/1': async ({ json }) => {
        details += 1;
        await detailGate.promise;
        if (observation === 'unavailable' && details < 3) return json({ message: 'detail unavailable' }, 503);
        const state = observation === 'scheduled' ? target : observation === 'completed'
          ? { ...target, status: 'completed' } : cancelled(target);
        return json({ data: state });
      },
    });
    await open(page, 1);
    await confirm(page).click();
    await show(page, 'Hasil pembatalan belum diketahui.');
    await submitEvents(page, 1);
    assert.equal(patches, 1);
    detailGate.resolve();
    if (observation === 'scheduled') {
      await show(page, 'Anda dapat mencoba lagi.');
      await confirm(page).click();
      await show(page, '3 booking member ikut dibatalkan.');
      assert.equal(patches, 2);
    } else {
      if (observation === 'unavailable') {
        await btn(page, 'Cek ulang status').waitFor();
        assert.equal(await confirm(page).isDisabled(), true);
        await btn(page, 'Kembali').click();
        await open(page, 1);
        assert.equal(await confirm(page).isDisabled(), true);
        await btn(page, 'Cek ulang status').click();
        await show(page, 'Status sesi belum dapat diperiksa.');
        await btn(page, 'Cek ulang status').click();
      }
      await show(page, observation === 'completed'
        ? 'Status terbaru sesi tidak mengizinkan pembatalan.' : 'Status server: sesi sudah dibatalkan.');
      assert.equal(await confirm(page).isDisabled(), true);
      assert.equal(await page.getByText(/berhasil dibatalkan/).count(), 0);
      assert.equal(requests.filter((r) => r.method === 'PATCH').length, 1);
    }
  });
}

test('R2 PATCH timeout rechecks detail before enabling retry', async (t) => {
  const target = schedule(1);
  const pending = gate();
  const started = gate();
  t.after(() => pending.resolve());
  const { page, requests } = await setup(t, [target], {
    '/admin/class-schedules/1/status': async ({ route }) => {
      started.resolve();
      await pending.promise;
      try { await route.abort(); } catch { /* Axios already timed out. */ }
    },
    '/admin/class-schedules/1': ({ json }) => json({ data: target }),
  });
  await open(page, 1);
  await confirm(page).click();
  await started.promise;
  // XMLHttpRequest uses a native browser timeout, independent of the mocked page clock.
  await page.getByText('Anda dapat mencoba lagi.').waitFor({ timeout: 15000 });
  assert.equal(await confirm(page).isEnabled(), true);
  assert.equal(requests.filter((r) => r.method === 'PATCH').length, 1);
  assert.equal(requests.filter((r) => r.path === '/admin/class-schedules/1').length, 1);
});

test('R5 lock same-tick, close, stale GET, dan identitas target B', async (t) => {
  const target = schedule(1);
  const other = schedule(2);
  const mutation = gate();
  const stale = gate();
  const patchStarted = gate();
  const staleStarted = gate();
  let holdNextList = false;
  let updated = false;
  const { page, requests } = await setup(t, [target, other], {
    '/admin/class-schedules': async ({ json }) => {
      if (holdNextList) {
        holdNextList = false;
        staleStarted.resolve();
        await stale.promise;
        try { await json(list([target, other])); } catch { /* Browser cancelled old GET. */ }
        return;
      }
      return json(list([updated ? cancelled(target) : target, other]));
    },
    '/admin/class-schedules/1/status': async ({ json }) => {
      patchStarted.resolve();
      await mutation.promise;
      updated = true;
      return json(result(target, 3));
    },
  });
  await open(page, 1);
  await submitEvents(page, 2);
  await patchStarted.promise;
  await btn(page, 'Membatalkan...').waitFor();
  assert.equal(await btn(page, 'Kembali').isDisabled(), true);
  await btn(page, '✕').evaluate((button) => button.click());
  await btn(row(page, 'Sesi 2'), 'Batal').evaluate((button) => button.click());
  assert.equal(await reason(page).inputValue(), '  QA pembatalan  ');
  holdNextList = true;
  await btn(page, 'Muat Ulang').evaluate((button) => button.click());
  await staleStarted.promise;
  mutation.resolve();
  await row(page, 'Sesi 1').getByText('Dibatalkan', { exact: true }).waitFor();
  stale.resolve();
  await open(page, 2);
  assert.equal(await row(page, 'Sesi 1').getByText('Dibatalkan', { exact: true }).count(), 1);
  assert.equal(requests.filter((r) => r.method === 'PATCH').length, 1);
});

test('R5 unmount saat PATCH pending tidak memulai GET baru', async (t) => {
  const target = schedule(1);
  const mutation = gate();
  const patchStarted = gate();
  const { page, requests } = await setup(t, [target], {
    '/admin/class-schedules/1/status': async ({ json }) => {
      patchStarted.resolve();
      await mutation.promise;
      return json(result(target, 3));
    },
  });
  await open(page, 1);
  await confirm(page).click();
  await patchStarted.promise;
  const listBefore = requests.filter((r) => r.path === '/admin/class-schedules').length;
  await page.getByRole('link', { name: 'Kelas & Jadwal', exact: true }).evaluate((link) => {
    const nextLink = [...link.closest('nav').querySelectorAll('a')].find((a) => a.pathname !== '/kelas');
    nextLink.click();
  });
  await page.waitForURL((url) => url.pathname !== '/kelas');
  const response = page.waitForResponse((r) => r.request().method() === 'PATCH');
  mutation.resolve();
  await response;
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(requests.filter((r) => r.path === '/admin/class-schedules').length, listBefore);
  assert.equal(await page.getByText(/berhasil dibatalkan/).count(), 0);
});

for (const total of [0, 100, 102]) {
  test('R7 master dengan ' + total + ' record', async (t) => {
    const classes = Array.from({ length: total }, (_, i) => classRecord(i + 1, i + 1 !== 102));
    const instructors = Array.from({ length: total }, (_, i) => instructorRecord(i + 1, i + 1 !== 102));
    const item = schedule(1, { class_id: 102, instructor_id: 102, start_time: '09:00' });
    const master = (items) => ({ entry, json }) => json(list(
      items.slice((entry.page - 1) * 100, entry.page * 100), entry.page, Math.max(1, Math.ceil(total / 100)),
    ));
    const { page, requests } = await setup(t, [item], {
      '/admin/classes': master(classes),
      '/admin/instructors': master(instructors),
      '/admin/class-schedules/1': ({ json }) => json({ data: item }),
    });
    await btn(page, 'Manajemen Kelas').click();
    if (total) await show(page, 'Kelas ' + total);
    else await show(page, 'Belum ada data kelas.');
    assert.equal(await page.locator('tbody tr').count(), Math.max(1, total));
    if (total === 102) {
      await btn(page, 'Jadwal Sesi 1 kurang peserta').click();
      await btn(row(page, 'Sesi 1'), 'Edit').click();
      const dropDowns = page.locator('form select');
      assert.equal(await dropDowns.nth(0).inputValue(), '102');
      assert.equal(await dropDowns.nth(1).inputValue(), '102');
      assert.equal(await page.getByRole('option', { name: 'Kelas 101', exact: true }).count(), 1);
      assert.equal(await page.getByRole('option', { name: 'Instruktur 101', exact: true }).count(), 1);
      await page.locator('form input[type=date]').fill('2026-12-01');
      await btn(page, 'Simpan').click();
      assert.equal(requests.find((r) => r.method === 'PUT').body.class_id, 102);
    }
    for (const endpoint of ['/admin/classes', '/admin/instructors']) {
      const pages = requests.filter((r) => r.path === endpoint).map((r) => r.page);
      assert.equal(pages.includes(2), total > 100);
      assert.equal(pages.includes(3), false);
    }
  });
}

test('R7 kegagalan halaman lanjutan dan retry tanpa memakai hasil parsial', async (t) => {
  let shouldFail = true;
  const { page } = await setup(t, [schedule(1)], {
    '/admin/classes': ({ entry, json }) => {
      if (entry.page === 1) return json(list([classRecord(1)], 1, 2));
      return shouldFail ? json({ message: 'Master halaman dua gagal.' }, 500)
        : json(list([classRecord(101)], 2, 2));
    },
  });
  await show(page, 'Master halaman dua gagal.');
  assert.equal(await btn(page, '+ Buat Jadwal').isDisabled(), true);
  shouldFail = false;
  await btn(page, 'Coba Lagi Muat Kelas & Instruktur').click();
  await btn(page, '+ Buat Jadwal').click();
  assert.equal(await page.getByRole('option', { name: 'Kelas 101', exact: true }).count(), 1);
});
