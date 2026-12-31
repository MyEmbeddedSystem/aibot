// Gửi lần lượt các kịch bản cho robot, mỗi 5 giây một cái.
import { randomUUID } from 'node:crypto'
import mqtt from 'mqtt'

const LAST_SCRIPT_MS = 8000 // chờ kịch bản cuối diễn xong

export async function connectRobot({ url, user, password, waitMs = 1000 }) {
  const client = await mqtt.connectAsync(url, { username: user, password, reconnectPeriod: 0, connectTimeout: 5000 }, false)
  const robot = { client, online: false, info: '' }
  client.on('message', (topic, payload) => {
    if (topic === 'aibot/online') robot.online = payload.toString() === '1'
    if (topic === 'aibot/info') robot.info = payload.toString()
  })
  await client.subscribeAsync(['aibot/online', 'aibot/info'])
  for (const end = Date.now() + waitMs; !(robot.online && robot.info) && Date.now() < end;) await sleep(20)
  return robot
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Trả về lý do kết thúc: 'xong', 'bị dừng', 'có lượt diễn mới', 'robot mất kết nối'
export async function play(robot, scripts, { every = 5000, log = console.log } = {}) {
  const { client } = robot
  const me = randomUUID()
  const firstId = Math.floor(Date.now() / 1000) % 1e8 * 10
  const lastId = firstId + scripts.length - 1
  let end
  const ended = new Promise((resolve) => (end = resolve))
  client.on('close', () => end('mất MQTT server'))
  client.on('message', (topic, payload) => {
    const text = payload.toString()
    if (topic === 'aibot/stop') end('bị dừng')
    if (topic === 'aibot/player' && text !== me) end('có lượt diễn mới')
    if (topic === 'aibot/online' && text === '0') end('robot mất kết nối')
    if (topic === 'aibot/done') {
      log(`  xong #${Number(text) - firstId + 1}`)
      if (Number(text) === lastId) end('xong')
    }
  })
  await client.subscribeAsync(['aibot/stop', 'aibot/player', 'aibot/done'])
  await client.publishAsync('aibot/player', me)

  let index = 0
  const send = () => {
    if (index === scripts.length) return
    const steps = scripts[index]
    client.publish('aibot/script', JSON.stringify({ id: firstId + index, steps }))
    log(`#${++index} ${steps.map((s) => [s.text ? `"${s.text}"` : s.face ?? s.screen, s.move].filter(Boolean).join('+')).join(' > ')}`)
    if (index === scripts.length) setTimeout(() => end('robot không báo diễn xong'), every + LAST_SCRIPT_MS).unref()
  }
  send()
  const timer = setInterval(send, every)
  const reason = await ended
  clearInterval(timer)
  return reason
}
