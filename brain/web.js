// Trang điều khiển ở http://localhost:8080. Chỉ nhận từ chính máy này.
import { readFileSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { IMAGE_BYTES, sendImage } from './image.js'
import { connectRobot, play } from './player.js'
import { FACES, parseScripts } from './script.js'

const PAGE = new URL('./web.html', import.meta.url)
const SHOWS = JSON.parse(readFileSync(new URL('./shows.json', import.meta.url), 'utf8')).map((act) => parseScripts(JSON.stringify(act)))
const WATCH_MS = 90000 // không còn trang nào mở thì ngừng diễn, không để xe tự chạy khi vắng người

const shuffle = (list) => list.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x)

const VIDEO_PORT = 4211, FRAME_MAX = 600 * 258 + 4, FRAME_TIMEOUT_MS = 8000

// Giữ một kết nối TCP tới robot; frame() xong khi robot đã vẽ xong khung đó
function createVideo(port) {
  let socket, waiting
  const fail = (e) => { socket?.destroy(); socket = null; waiting?.reject(e); waiting = null }
  return {
    async frame(ip, data) {
      if (waiting) throw new Error('khung trước chưa xong')
      if (!socket) {
        const s = net.connect({ host: ip, port, noDelay: true })
        socket = s
        s.on('error', (e) => socket === s && fail(e))
        s.on('close', () => socket === s && fail(new Error('robot ngắt kết nối video')))
        s.on('data', () => { waiting?.resolve(); waiting = null })
      }
      const timer = setTimeout(() => fail(new Error('robot không trả lời')), FRAME_TIMEOUT_MS)
      try {
        await new Promise((resolve, reject) => {
          waiting = { resolve, reject }
          socket.write(Buffer.concat([data, Buffer.from([255, 255])]))
        })
      } finally {
        clearTimeout(timer)
      }
    },
    close: () => { const s = socket; socket = null; s?.destroy() },
  }
}

async function readImage(req, max = IMAGE_BYTES) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > max) break
    chunks.push(chunk)
  }
  if (size > max) throw new Error('quá lớn')
  return Buffer.concat(chunks)
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (d) => { body += d; if (body.length > 1000) reject(new Error('quá dài')) })
    req.on('end', () => { try { resolve(JSON.parse(body)) } catch (e) { reject(e) } })
    req.on('error', reject)
  })
}

export async function startWeb({ port, url, user, password, every, log = console.log, videoPort = VIDEO_PORT }) {
  const robot = await connectRobot({ url, user, password, waitMs: 0 })
  const send = (topic, text, options) => robot.client.publishAsync(topic, text, options)
  const video = createVideo(videoPort)
  let screenHz = 1000000
  let showing = false, seenAt = 0, note = ''

  // Diễn các tiết mục có sẵn, xáo trộn, tới khi đổi chế độ / bị dừng / có lượt khác chen vào
  async function runShow() {
    if (showing) return
    showing = true
    let reason = 'chuyển sang tự lái' // có thể đổi ý ngay trong lúc đang nối
    const stage = await connectRobot({ url, user, password })
    try {
      while (robot.mode === 'script') {
        reason = await play(stage, shuffle(SHOWS).flat(), { log: () => {}, every, keepGoing: () => Date.now() - seenAt < WATCH_MS })
        if (reason !== 'xong') break
      }
    } finally {
      showing = false
      note = reason === 'chuyển sang tự lái' ? '' : `Ngừng diễn: ${reason}`
      await stage.client.endAsync(true)
      log(`Ngừng diễn: ${reason}`)
    }
  }

  const actions = {
    async '/mode'({ mode }) {
      if (!['manual', 'script'].includes(mode)) throw new Error('mode sai')
      note = ''
      robot.mode = mode
      await send('aibot/mode', mode, { retain: true })
      if (mode === 'script') {
        if (!robot.online) throw new Error('Robot chưa kết nối')
        runShow().catch((e) => { note = e.message })
      }
    },
    // Tốc độ vẽ màn; retained để robot khởi động lại vẫn giữ
    async '/screen'({ hz }) {
      if (!Number.isInteger(hz) || hz < 500000 || hz > 20000000) throw new Error('tốc độ màn sai')
      screenHz = hz
      await send('aibot/spi', String(hz), { retain: true })
    },
    async '/drive'({ left, right }) {
      if (![left, right].every((n) => Number.isInteger(n) && Math.abs(n) <= 100)) throw new Error('tốc độ sai')
      if (robot.mode === 'manual') await send('aibot/drive', `${left} ${right}`)
    },
    async '/face'({ face }) {
      if (!FACES.includes(face)) throw new Error('mặt sai')
      if (robot.mode === 'manual') await send('aibot/script', JSON.stringify({ id: 0, steps: [{ face, ms: 1000 }] }))
    },
    '/stop': () => send('aibot/stop', '1'),
  }

  const server = http.createServer(async (req, res) => {
    const reply = (code, data) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data))
    try {
      // Chặn trang web lạ mở trong cùng trình duyệt gửi lệnh vào đây
      if (!/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host ?? '')) return reply(403, { error: 'chỉ dùng trên máy này' })
      if (req.method === 'GET' && req.url === '/') {
        return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(readFileSync(PAGE))
      }
      if (req.method === 'GET' && req.url === '/state') {
        seenAt = Date.now()
        return reply(200, { online: robot.online, mode: robot.mode, showing, note, screenHz })
      }
      if (req.method === 'POST' && (req.url === '/image' || req.url === '/video')) {
        if (req.headers['content-type'] !== 'application/octet-stream') return reply(415, { error: 'sai kiểu dữ liệu' })
        if (robot.mode !== 'manual') throw new Error('Chuyển sang Tự lái trước')
        if (!robot.online) throw new Error('Robot chưa kết nối')
        if (req.url === '/video') {
          seenAt = Date.now()
          await video.frame(robot.info.match(/ip ([\d.]+)/)?.[1], await readImage(req, FRAME_MAX))
          return reply(200, { ok: true })
        }
        await sendImage(robot.client, await readImage(req))
        return reply(200, { ok: true })
      }
      const action = req.method === 'POST' && Object.hasOwn(actions, req.url) && actions[req.url]
      if (!action) return reply(404, { error: 'không có' })
      if (req.headers['content-type'] !== 'application/json') return reply(415, { error: 'cần JSON' })
      seenAt = Date.now()
      await action(await readJson(req))
      reply(200, { ok: true })
    } catch (e) {
      reply(400, { error: e.message })
    }
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve))
  await actions['/mode']({ mode: 'manual' }) // mở server lên thì xe đứng yên chờ lệnh

  return {
    port: server.address().port,
    close: async () => {
      video.close()
      if (robot.client.connected) await send('aibot/stop', '1')
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
      await robot.client.endAsync(true)
    },
  }
}
