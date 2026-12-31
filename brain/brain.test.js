import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import mqtt from 'mqtt'
import { startBroker } from './broker.js'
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
