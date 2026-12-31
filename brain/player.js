// Gửi lần lượt các kịch bản cho robot, mỗi 5 giây một cái.
import { randomUUID } from 'node:crypto'
import mqtt from 'mqtt'

const LAST_SCRIPT_MS = 8000 // chờ kịch bản cuối diễn xong

export async function connectRobot({ url, user, password, waitMs = 1000 }) {
  const client = await mqtt.connectAsync(url, { username: user, password, reconnectPeriod: 0, connectTimeout: 5000 }, false)
  const robot = { client, online: false, info: '', mode: '' }
  client.on('message', (topic, payload) => {
    if (topic === 'aibot/mode') robot.mode = payload.toString()
    if (topic === 'aibot/online') robot.online = payload.toString() === '1'
    if (topic === 'aibot/info') robot.info = payload.toString()
  })
  await client.subscribeAsync(['aibot/mode', 'aibot/online', 'aibot/info'])
  for (const end = Date.now() + waitMs; !(robot.online && robot.info) && Date.now() < end;) await sleep(20)
  return robot
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Trả về lý do kết thúc: 'xong', 'bị dừng', 'có lượt diễn mới', 'chuyển sang tự lái',
// 'robot mất kết nối'...
export async function play(robot, scripts, { every = 5000, log = console.log, keepGoing = () => true } = {}) {
  const { client } = robot
  const me = randomUUID()
  const firstId = Math.floor(Date.now() / 1000) % 1e8 * 10
  const lastId = firstId + scripts.length - 1
  let end
  const ended = new Promise((resolve) => (end = resolve))
  const onClose = () => end('mất MQTT server')
  const onMessage = (topic, payload) => {
    const text = payload.toString()
    if (topic === 'aibot/stop') end('bị dừng')
    if (topic === 'aibot/mode' && text === 'manual') end('chuyển sang tự lái')
    if (topic === 'aibot/player' && text !== me) end('có lượt diễn mới')
    if (topic === 'aibot/online' && text === '0') end('robot mất kết nối')
    if (topic === 'aibot/done') {
      log(`  xong #${Number(text) - firstId + 1}`)
      if (Number(text) === lastId) end('xong')
    }
  }
  client.on('close', onClose)
  client.on('message', onMessage)
  await client.subscribeAsync(['aibot/stop', 'aibot/player', 'aibot/done'])
  await client.publishAsync('aibot/player', me)

  let index = 0
  const send = () => {
    if (index === scripts.length) return
    if (!keepGoing()) return end('không còn ai xem')
    const steps = scripts[index]
    client.publish('aibot/script', JSON.stringify({ id: firstId + index, steps }))
    log(`#${++index} ${steps.map((s) => [s.text ? `"${s.text}"` : s.face ?? s.screen, s.move].filter(Boolean).join('+')).join(' > ')}`)
    if (index === scripts.length) setTimeout(() => end('robot không báo diễn xong'), every + LAST_SCRIPT_MS).unref()
  }
  send()
  const timer = setInterval(send, every)
  const reason = await ended
  clearInterval(timer)
  client.off('close', onClose)
  client.off('message', onMessage)
  return reason
}
