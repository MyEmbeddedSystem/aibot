import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import net from 'node:net'
import test from 'node:test'
import mqtt from 'mqtt'
import { startBroker } from './broker.js'
import { startWeb } from './web.js'
import { connectRobot, play } from './player.js'
import { FACES, MOVES, SCREENS, parseScripts, toAscii } from './script.js'

const auth = { user: 'aibot', password: 'x' }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('bỏ dấu tiếng Việt và ký tự lạ', () => assert.equal(toAscii('Đói  bụng quá 😀!'), 'Doi bung qua !'))

test('nhận kịch bản đúng, từ chối kịch bản sai', () => {
  const one = (step) => parseScripts(JSON.stringify([[step]]))[0][0]
  assert.equal(one({ screen: 'text', text: 'chào', ms: 2000 }).text, 'chao')
  one({ face: 'happy', move: 'wiggle', amount: 3, blink: 2, ms: 1000 })
  for (const bad of [
    { ms: 99999 }, { face: 'happy' }, { face: 'vui', ms: 1000 }, { move: 'chay_xa', ms: 1000 },
    { move: 'wiggle', amount: 50, ms: 1000 }, { screen: 'text', ms: 1000 }, { screen: 'text', text: '😀', ms: 1000 },
    { screen: 'pong', face: 'happy', ms: 1000 }, { speed: 100, ms: 1000 },
  ]) assert.throws(() => one(bad), undefined, JSON.stringify(bad))
  assert.throws(() => parseScripts('[[{"ms":3000},{"ms":3000}]]'), /6000/)
  assert.throws(() => parseScripts('[]'))
})

test('tên mặt, cảnh, cử động khớp với firmware', () => {
  const src = (f) => readFileSync(new URL(`../firmware/src/${f}`, import.meta.url), 'utf8')
  const names = (text, from) => [...text.split(from)[1].split('\n};')[0].matchAll(/^\s+\{"(\w+)"/gm)].map((m) => m[1])
  assert.deepEqual(names(src('face.h'), 'Face FACES[]'), FACES)
  assert.deepEqual(names(src('moves.h'), 'Move MOVES[]'), MOVES)
  assert.deepEqual([...src('scenes.h').match(/SCENE_NAMES\[\] = \{(.*)\}/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]), SCREENS)
})

test('mọi cử động đều quay về chỗ cũ hoặc chỉ xoay tại chỗ', () => {
  const src = readFileSync(new URL('../firmware/src/moves.h', import.meta.url), 'utf8')
  let checked = 0
  for (const [, name, count, beats] of src.matchAll(/\{"(\w+)", \d+, (\d), \{(.*)\}\},/g)) {
    const list = [...beats.matchAll(/\{(-?\d), (-?\d), (\d)\}/g)].map((m) => m.slice(1).map(Number))
    checked++
    assert.equal(list.length, Number(count), name)
    if (list.every(([l, r]) => l === -r)) continue
    assert.equal(list.reduce((sum, [l, , n]) => sum + l * n, 0), 0, name)
    assert.equal(list.reduce((sum, [, r, n]) => sum + r * n, 0), 0, name)
  }
  assert.equal(checked, MOVES.length)
})

test('sai mật khẩu thì không vào được', async () => {
  const broker = await startBroker({ port: 0, ...auth, beacon: false })
  await assert.rejects(connectRobot({ url: `mqtt://127.0.0.1:${broker.port}`, user: 'aibot', password: 'sai' }))
  await broker.close()
})

test('gửi lần lượt, kết thúc khi xong / bị dừng / có lượt mới / robot rớt', async () => {
  const broker = await startBroker({ port: 0, ...auth, beacon: false })
  const url = `mqtt://127.0.0.1:${broker.port}`
  const esp = await mqtt.connectAsync(url, { username: auth.user, password: auth.password })
  const got = []
  await esp.subscribeAsync('aibot/script')
  esp.on('message', (topic, p) => {
    const s = JSON.parse(p)
    got.push(s.steps[0].face)
    esp.publish('aibot/done', String(s.id))
  })
  await esp.publishAsync('aibot/online', '1', { retain: true })
  const scripts = (...faces) => parseScripts(JSON.stringify(faces.map((face) => [{ face, ms: 1000 }])))
  const run = async (list) => {
    const robot = await connectRobot({ url, ...auth, waitMs: 100 })
    assert.ok(robot.online)
    const reason = await play(robot, list, { every: 40, log: () => {} })
    await robot.client.endAsync(true)
    return reason
  }
  assert.equal(await run(scripts('happy', 'sad', 'up')), 'xong')
  assert.deepEqual(got, ['happy', 'sad', 'up'])

  const long = scripts(...Array(100).fill('happy'))
  const stopped = run(long)
  await wait(250)
  await esp.publishAsync('aibot/stop', '1')
  assert.equal(await stopped, 'bị dừng')

  const older = run(long)
  await wait(250)
  assert.equal(await run(scripts('love')), 'xong')
  assert.equal(await older, 'có lượt diễn mới')

  const lost = run(long)
  await wait(250)
  await esp.publishAsync('aibot/online', '0', { retain: true })
  assert.equal(await lost, 'robot mất kết nối')
  await esp.endAsync()
  await broker.close()
})

test('trang web: lái, đổi chế độ, tự diễn, chặn yêu cầu lạ', async () => {
  const broker = await startBroker({ port: 0, ...auth, beacon: false })
  const url = `mqtt://127.0.0.1:${broker.port}`
  const esp = await mqtt.connectAsync(url, { username: auth.user, password: auth.password })
  const got = []
  esp.on('message', (topic, p) => {
    got.push([topic, p.toString()])
    if (topic === 'aibot/script') esp.publish('aibot/done', String(JSON.parse(p).id))
  })
  await esp.subscribeAsync(['aibot/script', 'aibot/drive', 'aibot/mode', 'aibot/stop'])
  await esp.publishAsync('aibot/online', '1', { retain: true })
  await esp.publishAsync('aibot/info', 'ip 127.0.0.1, x', { retain: true })
  let received = Buffer.alloc(0)
  const screen = net.createServer((s) => s.on('error', () => {}).on('data', (d) => {
    received = Buffer.concat([received, d])
    if (received.at(-1) === 255) s.write(Buffer.from([1]))
  }))
  await new Promise((resolve) => screen.listen(0, '127.0.0.1', resolve))
  const web = await startWeb({ videoPort: screen.address().port, port: 0, url, ...auth, every: 30, log: () => {} })
  const base = `http://127.0.0.1:${web.port}`
  const post = async (path, body, headers = { 'content-type': 'application/json' }) =>
    (await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) })).status
  const last = (topic) => got.filter(([t]) => t === topic).at(-1)?.[1]
  const count = (topic) => got.filter(([t]) => t === topic).length
  const state = async () => (await fetch(base + '/state')).json()

  await wait(50)
  assert.equal(last('aibot/mode'), 'manual')
  assert.match(await (await fetch(base)).text(), /WASD|W A S D/)
  assert.equal(await post('/drive', { left: 40, right: -40 }), 200)
  await wait(30)
  assert.equal(last('aibot/drive'), '40 -40')
  assert.equal(await post('/drive', { left: 500, right: 0 }), 400)
  assert.equal(await post('/drive', { left: 1, right: 1 }, { 'content-type': 'text/plain' }), 415)
  assert.equal(await post('/face', { face: 'laugh' }), 200)

  const parts = []
  esp.on('message', (topic, p) => topic === 'aibot/image' && parts.push(p))
  await esp.subscribeAsync('aibot/image')
  const image = Buffer.from(Array.from({ length: 153600 }, (_, i) => i % 251))
  const sendImage = async (body) => (await fetch(base + '/image', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body })).status
  const frame = Buffer.alloc(258, 7)
  for (let i = 0; i < 2; i++) {
    const res = await fetch(base + '/video', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: frame })
    assert.equal(res.status, 200)
  }
  assert.ok(received.equals(Buffer.concat([frame, Buffer.from([255, 255]), frame, Buffer.from([255, 255])])))
  assert.equal(await post('/screen', { hz: 4000000 }), 200)
  assert.equal(await post('/screen', { hz: 99000000 }), 400)
  assert.equal((await state()).screenHz, 4000000)
  assert.equal(await sendImage(image), 200)
  assert.equal(await sendImage(image.subarray(1)), 400)
  await wait(50)
  assert.deepEqual(parts.map((p) => p.readUInt16LE()), Array.from({ length: 120 }, (_, i) => i * 2))
  assert.ok(Buffer.concat(parts.map((p) => p.subarray(2))).equals(image))

  assert.equal(await post('/mode', { mode: 'script' }), 200)
  await wait(400)
  assert.ok(count('aibot/script') > 3)
  assert.ok((await state()).showing)
  const drives = count('aibot/drive')
  await post('/drive', { left: 40, right: 40 })
  await wait(30)
  assert.equal(count('aibot/drive'), drives, 'đang diễn thì không lái được')

  await post('/mode', { mode: 'manual' })
  await wait(80)
  assert.equal((await state()).showing, false)
  const scripts = count('aibot/script')
  await wait(120)
  assert.equal(count('aibot/script'), scripts, 'tự lái thì không gửi kịch bản nữa')
  await post('/mode', { mode: 'script' })
  await post('/mode', { mode: 'manual' })
  await wait(150)
  assert.equal(count('aibot/script'), scripts, 'đổi ý ngay thì không diễn')
  await web.close()
  screen.close()
  await esp.endAsync()
  await broker.close()
})
