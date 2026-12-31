// Lệnh điều khiển robot. Cách viết kịch bản: ../.claude/skills/aibot/SKILL.md
//   node robot.js status
//   node robot.js play kichban.json     (hoặc "-" để đọc từ stdin)
//   node robot.js stop
//   node robot.js spi 2000000          (thử tốc độ vẽ màn, tới khi khởi động lại)
import { readFileSync } from 'node:fs'
import { PASSWORD, PORT, USER } from './config.js'
import { connectRobot, play } from './player.js'
import { parseScripts } from './script.js'

const [command, file] = process.argv.slice(2)

async function main() {
  // Kiểm tra kịch bản trước khi nối, lỗi thì robot không diễn nửa chừng
  const scripts = command === 'play' ? parseScripts(readFileSync(file === '-' ? 0 : file, 'utf8')) : null
  if (!['status', 'play', 'stop', 'spi'].includes(command)) throw new Error('Dùng: node robot.js status | play <file.json|-> | stop | spi <Hz>')

  const robot = await connectRobot({ url: `mqtt://127.0.0.1:${PORT}`, user: USER, password: PASSWORD })
    .catch((e) => { throw new Error(`Không vào được MQTT server (${e.code ?? e.message}). Chạy "npm start" trong brain/ trước.`) })
  try {
    if (command === 'stop') {
      await robot.client.publishAsync('aibot/stop', '1')
      return console.log('Đã gửi lệnh dừng')
    }
    if (!robot.online) throw new Error('Robot chưa kết nối')
    if (command === 'spi') {
      await robot.client.publishAsync('aibot/spi', String(Number(file)))
      return console.log(`Tốc độ vẽ: ${Number(file)} Hz`)
    }
    if (command === 'status') return console.log(`Robot đang kết nối: ${robot.info}`)
    const reason = await play(robot, scripts)
    console.log(`Kết thúc: ${reason}`)
    if (reason !== 'xong') process.exitCode = 1
  } finally {
    await robot.client.endAsync(true)
  }
}

main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
