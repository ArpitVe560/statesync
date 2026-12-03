// Drives a real browser through the five demo scenarios.
//   1. npx playwright install chromium     (once)
//   2. npm run demo                         (leave running)
//   3. npm run e2e                          (in a second terminal)
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const BASE = process.env.BASE ?? 'http://localhost:4000'
const shots = fileURLToPath(new URL('./shots', import.meta.url))
mkdirSync(shots, { recursive: true })

const email = `demo-${Date.now()}@example.com`
const password = 'password-123'
const profile = mkdtempSync(join(tmpdir(), 'statesync-laptop-'))
const errors = []

const step = (s) => console.log(`  ok  ${s}`)
const shot = (page, name) => page.screenshot({ path: join(shots, `${name}.png`) })

async function until(fn, what, ms = 15000) {
  const end = Date.now() + ms
  let last
  while (Date.now() < end) {
    try {
      last = await fn()
      if (last) return last
    } catch (e) {
      last = e.message
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error(`Timed out waiting for: ${what} (last: ${last})`)
}

function watch(page, name) {
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  page.on('console', (m) => {
    // failed requests are expected while a device is offline
    if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|WebSocket/.test(m.text())) errors.push(`${name}: ${m.text()}`)
  })
}

async function device(context, name, kind) {
  await context.addInitScript(
    ([n, k]) => {
      if (!localStorage.getItem('statesync.device')) localStorage.setItem('statesync.device', JSON.stringify({ id: `${k}-${Math.random().toString(36).slice(2)}`, name: n, kind: k }))
    },
    [name, kind],
  )
  const page = context.pages()[0] ?? (await context.newPage())
  watch(page, name)
  return page
}

const laptopOptions = { viewport: { width: 1440, height: 900 } }
const openLaptop = () => chromium.launchPersistentContext(profile, laptopOptions)

const synced = (page) => until(async () => (await page.getByTestId('sync-pill').first().innerText()).trim() === 'Synced', 'sync pill to read Synced')
const widget = (page, type) => page.locator(`article[data-type="${type}"]`).first()
const textBox = (page) => widget(page, 'text').locator('textarea')
const stagePressed = (page, name) => page.getByRole('group', { name: 'Workflow stage' }).getByRole('button', { name }).getAttribute('aria-pressed')
const place = (loc) => loc.evaluate((e) => [e.style.left, e.style.top, e.style.width, e.style.height].join(' '))

async function server(path, token) {
  const r = await fetch(`${BASE}/api${path}`, { headers: { Authorization: `Bearer ${token}` } })
  return r.json()
}

let laptop = await openLaptop()
let a = await device(laptop, 'Laptop A', 'desktop')
const browser = await chromium.launch()

try {
  console.log('Scenario 1: normal state recovery')
  await a.goto(BASE)
  await shot(a, '01-landing')
  await a.goto(`${BASE}/register`)
  await a.getByLabel('Name').fill('Asha Rao')
  await a.getByLabel('Email').fill(email)
  await a.getByLabel('Password').fill(password)
  await a.getByRole('button', { name: 'Create account' }).click()
  await a.waitForURL('**/app')
  await a.getByRole('button', { name: 'Create your first workspace' }).click()
  await a.getByRole('dialog').getByLabel('Name').fill('Launch plan')
  await a.getByRole('button', { name: 'Create workspace', exact: true }).click()
  await a.waitForURL('**/w/*')
  const wid = a.url().split('/w/')[1]
  const token = await a.evaluate(() => JSON.parse(localStorage.getItem('statesync.session')).token)

  for (const k of ['Text', 'Task list', 'Calculator']) await a.getByRole('button', { name: `Add ${k}`, exact: true }).click()
  await textBox(a).fill('Quarterly goals: ship the sync engine')
  await widget(a, 'tasks').getByPlaceholder('Add a task and press Enter').fill('Record the walkthrough')
  await widget(a, 'tasks').getByPlaceholder('Add a task and press Enter').press('Enter')
  await widget(a, 'tasks').getByPlaceholder('Add a task and press Enter').fill('Half-typed follow up')
  await widget(a, 'calc').locator('input[data-f="expr"]').fill('1200*18%')
  assert.equal(await widget(a, 'calc').getByTestId('calc-result').innerText(), '216')

  const text = widget(a, 'text')
  const before = await place(text)
  const grip = await text.getByTestId('drag').boundingBox()
  await a.mouse.move(grip.x + 40, grip.y + 15)
  await a.mouse.down()
  await a.mouse.move(grip.x + 80, grip.y + 345, { steps: 8 })
  await a.mouse.up()
  const corner = await text.getByTestId('resize').boundingBox()
  await a.mouse.move(corner.x + 10, corner.y + 10)
  await a.mouse.down()
  await a.mouse.move(corner.x + 90, corner.y + 42, { steps: 6 })
  await a.mouse.up()
  const moved = await place(text)
  assert.notEqual(moved, before, 'drag and resize changed the widget')
  step('added widgets, edited text, dragged and resized')

  await textBox(a).click()
  await textBox(a).evaluate((e) => e.setSelectionRange(9, 14))
  await textBox(a).press('Shift')
  await synced(a)
  await a.waitForTimeout(500)
  await a.reload()
  await textBox(a).waitFor()
  assert.equal(await textBox(a).inputValue(), 'Quarterly goals: ship the sync engine')
  assert.equal(await widget(a, 'tasks').getByPlaceholder('Add a task and press Enter').inputValue(), 'Half-typed follow up')
  assert.equal(await widget(a, 'calc').locator('input[data-f="expr"]').inputValue(), '1200*18%')
  assert.equal(await place(widget(a, 'text')), moved)
  await until(() => textBox(a).evaluate((e) => document.activeElement === e && e.selectionStart === 9 && e.selectionEnd === 14), 'focus and selection restored')
  assert.equal(await widget(a, 'text').getAttribute('aria-current'), 'true')
  step('refresh restored text, drafts, calculation, layout, selected widget and cursor')
  await shot(a, '02-editor')

  // worst case: the page is reloaded in the very same instant as the last keystroke
  const settled = await textBox(a).inputValue()
  for (const value of ['typed and gone', 'gone again', settled]) {
    await textBox(a).evaluate((e, v) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, v)
      e.dispatchEvent(new Event('input', { bubbles: true }))
      location.reload()
    }, value)
    await a.waitForLoadState('load')
    await until(async () => (await textBox(a).inputValue()) === value, `"${value}" survives an instant reload`)
  }
  step('nothing is lost when reloading in the same instant as a keystroke')

  console.log('Scenario 2: offline editing')
  await a.evaluate(() => navigator.serviceWorker.ready.then(() => 1))
  await until(() => a.evaluate(() => !!navigator.serviceWorker.controller), 'service worker in control')
  await laptop.setOffline(true)
  await until(async () => (await a.getByTestId('sync-pill').first().innerText()).includes('Offline'), 'offline indicator')
  await textBox(a).fill('Written with no connection at all')
  await a.getByRole('button', { name: 'Add Note', exact: true }).click()
  await widget(a, 'note').locator('textarea').fill('Offline note')
  await a.getByRole('group', { name: 'Workflow stage' }).getByRole('button', { name: 'Build' }).click()
  await a.waitForTimeout(600)
  await a.reload()
  await textBox(a).waitFor()
  assert.equal(await textBox(a).inputValue(), 'Written with no connection at all')
  assert.equal(await widget(a, 'note').locator('textarea').inputValue(), 'Offline note')
  assert.equal(await stagePressed(a, 'Build'), 'true')
  await until(async () => /Offline\s*[1-9]/.test(await a.getByTestId('sync-pill').first().innerText()), 'queued changes counted after the offline refresh')
  step('refresh while offline kept every change')
  await a.close()
  a = await laptop.newPage()
  watch(a, 'Laptop A')
  await a.goto(`${BASE}/w/${wid}`)
  assert.equal(await textBox(a).inputValue(), 'Written with no connection at all')
  step('closing the tab and reopening offline kept every change')
  assert.equal((await server(`/workspaces/${wid}`, token)).doc.widgets && Object.values((await server(`/workspaces/${wid}`, token)).doc.widgets).some((w) => w.data.text === 'Offline note'), false)
  await shot(a, '03-offline')
  await laptop.setOffline(false)
  await synced(a)
  await until(async () => Object.values((await server(`/workspaces/${wid}`, token)).doc.widgets).some((w) => w.data.text === 'Offline note'), 'server has the offline note')
  step('reconnecting uploaded the queued changes')

  console.log('Scenario 3: cross-device recovery')
  const tablet = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })
  const b = await device(tablet, 'Tablet B', 'tablet')
  await b.goto(`${BASE}/login`)
  await b.getByLabel('Email').fill(email)
  await b.getByLabel('Password').fill(password)
  await b.getByRole('button', { name: 'Sign in' }).click()
  await b.waitForURL('**/recovery')
  await b.getByRole('heading', { name: 'Launch plan' }).waitFor()
  await until(async () => (await b.locator('body').innerText()).includes('Laptop A'), 'recovery names the other device')
  await shot(b, '04-recovery-on-tablet')
  await b.getByRole('button', { name: 'Resume work' }).click()
  await textBox(b).waitFor()
  assert.equal(await textBox(b).inputValue(), 'Written with no connection at all')
  assert.equal(await stagePressed(b, 'Build'), 'true')
  assert.equal(await place(widget(b, 'text')), moved)
  assert.equal(await widget(b, 'tasks').getByPlaceholder('Add a task and press Enter').inputValue(), 'Half-typed follow up')
  await b.getByText('Resumed where you left off on').waitFor()
  assert.equal(await b.locator('article[aria-current="true"]').count(), 1)
  step('second device resumed layout, drafts, stage and selection')

  await textBox(a).fill('Live update from the laptop')
  await until(async () => (await textBox(b).inputValue()) === 'Live update from the laptop', 'tablet receives live edit')
  await widget(b, 'note').locator('textarea').fill('Reply from the tablet')
  await until(async () => (await widget(a, 'note').locator('textarea').inputValue()) === 'Reply from the tablet', 'laptop receives live edit')
  if (!(await a.getByTestId('connected').isVisible())) await a.getByTestId('sync-pill').first().click()
  await until(async () => (await a.getByTestId('connected').innerText()).includes('Tablet B'), 'connected devices list')
  step('edits travel both ways in real time and connected devices are listed')
  await synced(a)
  await synced(b)
  await shot(a, '05-sync-panel')

  console.log('Scenario 4: conflict resolution')
  await a.getByRole('button', { name: 'Go offline' }).click()
  await until(async () => (await a.getByTestId('net-state').innerText()).includes('Offline'), 'laptop offline')
  await textBox(a).fill('Laptop wording')
  await a.getByRole('button', { name: 'Add Progress', exact: true }).click()
  await textBox(b).fill('Tablet wording')
  await b.getByRole('group', { name: 'Workflow stage' }).getByRole('button', { name: 'Review' }).click()
  await until(async () => {
    const d = (await server(`/workspaces/${wid}`, token)).doc
    return d.stage === 'review' && Object.values(d.widgets).some((w) => w.data.text === 'Tablet wording')
  }, 'tablet changes reach the server')
  await a.getByRole('button', { name: 'Reconnect' }).first().click()
  await a.waitForURL('**/conflicts/*')
  await a.getByRole('heading', { name: /Two versions of/ }).waitFor()
  assert.equal(await a.locator('fieldset').count(), 1, 'only the overlapping field is a conflict')
  const onServer = await server(`/workspaces/${wid}`, token)
  assert.ok(Object.values(onServer.doc.widgets).some((w) => w.data.text === 'Tablet wording'), 'server copy not overwritten')
  assert.ok(await a.getByRole('button', { name: 'Apply choices' }).isDisabled())
  await a.reload()
  await a.getByText('Laptop wording').waitFor()
  await a.getByText('Tablet wording').waitFor()
  step('overlapping edit raised a conflict; both versions kept, even across a refresh')
  await shot(a, '06-conflict')
  await a.locator('label[data-side="local"]').click()
  await a.getByRole('button', { name: 'Apply choices' }).click()
  await a.waitForURL(`**/w/${wid}`)
  await textBox(a).waitFor()
  assert.equal(await textBox(a).inputValue(), 'Laptop wording')
  assert.equal(await stagePressed(a, 'Review'), 'true', 'non-overlapping tablet change merged')
  assert.equal(await widget(a, 'progress').count(), 1, 'non-overlapping laptop change kept')
  await until(async () => (await textBox(b).inputValue()) === 'Laptop wording', 'tablet receives the resolution')
  await until(async () => (await widget(b, 'progress').count()) === 1, 'tablet receives the new widget')
  step('chosen version applied, other changes combined, both devices agree')

  if (!(await a.getByTestId('timeline').isVisible())) {
    await a.getByTestId('sync-pill').first().click()
    if (!(await a.getByTestId('timeline').isVisible())) await a.getByRole('tab', { name: 'Sync and activity' }).click()
  }
  const line = await a.getByTestId('timeline').innerText()
  for (const s of ['Workspace created', 'Internet disconnected', 'Changes saved locally', 'Internet restored', 'Changes synchronized', 'Conflict resolved']) assert.ok(line.includes(s), `timeline shows "${s}"`)
  step('timeline tells the whole story')
  await synced(a)
  await shot(a, '07-timeline')

  console.log('Scenario 5: workflow recovery after closing the browser')
  await tablet.close()
  await a.getByRole('group', { name: 'Workflow stage' }).getByRole('button', { name: 'Ship' }).click()
  await widget(a, 'calc').getByTestId('drag').click()
  await synced(a)
  await a.waitForTimeout(1500)
  await laptop.close()
  laptop = await openLaptop()
  a = await device(laptop, 'Laptop A', 'desktop')
  await a.goto(BASE)
  await a.waitForURL('**/recovery')
  await a.getByRole('heading', { name: /Welcome back, Asha/ }).waitFor()
  assert.match(await a.locator('li[aria-current="step"]').innerText(), /Ship/)
  await shot(a, '08-recovery')
  await a.getByRole('button', { name: 'Resume work' }).click()
  await textBox(a).waitFor()
  assert.equal(await stagePressed(a, 'Ship'), 'true')
  assert.equal(await widget(a, 'calc').getAttribute('aria-current'), 'true')
  step('reopened browser offered recovery and returned to the Ship stage')

  console.log('Extras')
  await a.goto(`${BASE}/app`)
  await a.getByRole('heading', { name: 'Recent workspaces' }).waitFor()
  await synced(a)
  await shot(a, '09-dashboard')
  await a.getByRole('link', { name: 'Settings' }).first().click()
  await a.getByRole('radio', { name: 'dark' }).click()
  await a.waitForTimeout(500) // let colour transitions finish
  await shot(a, '10-settings-dark')
  await a.getByRole('link', { name: 'Home' }).first().click()
  await a.waitForTimeout(500)
  await shot(a, '11-dashboard-dark')
  await a.goto(`${BASE}/w/${wid}`)
  await textBox(a).waitFor()
  await shot(a, '12-editor-dark')

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const p = await device(phone, 'Phone C', 'phone')
  await p.goto(BASE)
  await shot(p, '13-landing-phone')
  await p.goto(`${BASE}/login`)
  await p.getByLabel('Email').fill(email)
  await p.getByLabel('Password').fill(password)
  await p.getByRole('button', { name: 'Sign in' }).click()
  await p.waitForURL('**/recovery')
  await shot(p, '14-recovery-phone')
  await p.getByRole('button', { name: 'Resume work' }).click()
  await textBox(p).waitFor()
  await p.waitForTimeout(500)
  await shot(p, '15-editor-phone')
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(wide <= 0, `phone editor overflows by ${wide}px`)
  await p.goto(`${BASE}/app`)
  await p.getByRole('heading', { name: 'Recent workspaces' }).waitFor()
  await shot(p, '16-dashboard-phone')
  assert.ok((await p.evaluate(() => document.querySelector('main').scrollWidth - document.querySelector('main').clientWidth)) <= 0, 'phone dashboard overflows')
  step('phone layout works without sideways scrolling')

  // delete on one device, watch it disappear on another, then sign out
  await a.goto(`${BASE}/app`)
  await a.getByRole('button', { name: 'Delete Launch plan' }).click()
  await a.getByRole('button', { name: 'Delete workspace' }).click()
  await a.getByRole('heading', { name: 'No workspaces yet' }).waitFor()
  await p.getByRole('heading', { name: 'No workspaces yet' }).waitFor()
  step('deletion reaches other devices')
  await a.getByRole('button', { name: 'Sign out' }).click()
  await a.waitForURL('**/login')
  await a.goto(`${BASE}/app`)
  await a.waitForURL('**/login')
  step('sign out protects private pages')

  assert.deepEqual(errors, [], 'no browser errors')
  console.log('\nAll scenarios passed.')
} catch (e) {
  await shot(a, 'failure').catch(() => {})
  console.error(`\nFAILED: ${e.message}`)
  if (errors.length) console.error(errors.join('\n'))
  process.exitCode = 1
} finally {
  await laptop.close().catch(() => {})
  await browser.close()
  rmSync(profile, { recursive: true, force: true })
}
