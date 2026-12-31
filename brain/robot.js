// Lệnh điều khiển robot. Cách viết kịch bản: ../.claude/skills/aibot/SKILL.md
//   node robot.js status
//   node robot.js play kichban.json     (hoặc "-" để đọc từ stdin)
//   node robot.js stop
//   node robot.js mode script|manual   (đổi giữa kịch bản và người dùng tự lái)
//   node robot.js image anh.png [x,y,rộng,cao]
//   node robot.js spi 2000000          (thử tốc độ vẽ màn, tới khi khởi động lại)
import { readFileSync } from 'node:fs'
import { PASSWORD, PORT, USER } from './config.js'
import { loadImage, sendImage } from './image.js'
import { connectRobot, play } from './player.js'
import { parseScripts } from './script.js'

const [command, file, crop] = process.argv.slice(2)

async function main() {
  // Kiểm tra kịch bản trước khi nối, lỗi thì robot không diễn nửa chừng
  const scripts = command === 'play' ? parseScripts(readFileSync(file === '-' ? 0 : file, 'utf8')) : null
  if (!['status', 'play', 'stop', 'mode', 'image', 'spi'].includes(command)) throw new Error('Dùng: node robot.js status | play <file.json|-> | stop | mode script|manual | image <file> [x,y,w,h] | spi <Hz>')
  if (command === 'mode' && !['script', 'manual'].includes(file)) throw new Error('mode phải là script hoặc manual')

  const image = command === 'image' && await loadImage(file, crop)

  const robot = await connectRobot({ url: `mqtt://127.0.0.1:${PORT}`, user: USER, password: PASSWORD })
    .catch((e) => { throw new Error(`Không vào được MQTT server (${e.code ?? e.message}). Chạy "npm start" trong brain/ trước.`) })
  try {
    if (command === 'stop') {
      await robot.client.publishAsync('aibot/stop', '1')
      return console.log('Đã gửi lệnh dừng')
    }
    if (command === 'mode') {
      await robot.client.publishAsync('aibot/mode', file, { retain: true })
      return console.log(`Chế độ: ${file}`)
    }
    if (!robot.online) throw new Error('Robot chưa kết nối')
    if (command === 'image') {
      await sendImage(robot.client, image)
      return console.log('Đã gửi ảnh')
    }
    if (command === 'spi') {
      await robot.client.publishAsync('aibot/spi', String(Number(file)))
      return console.log(`Tốc độ vẽ: ${Number(file)} Hz`)
    }
    if (command === 'status') return console.log(`Robot đang kết nối: ${robot.info}. Chế độ: ${robot.mode}`)
    if (robot.mode === 'manual') throw new Error('Người dùng đang ở chế độ tự lái. Đổi bằng: node robot.js mode script')
    const reason = await play(robot, scripts)
    console.log(`Kết thúc: ${reason}`)
    if (reason !== 'xong') process.exitCode = 1
  } finally {
    await robot.client.endAsync() // không ép đóng, kẻo mất gói cuối
  }
}

main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
