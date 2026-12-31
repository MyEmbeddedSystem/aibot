// Chạy MQTT server và trang điều khiển: npm start
import { startBroker } from './broker.js'
import { PASSWORD, PORT, USER } from './config.js'
import { startWeb } from './web.js'

const WEB_PORT = 8080
const now = () => new Date().toLocaleTimeString('vi-VN')

const broker = await startBroker({
  port: PORT, user: USER, password: PASSWORD,
  log: (line) => /aibot\/(drive|image)/.test(line) || console.log(now(), line), // lệnh lái và ảnh quá nhiều để in
})
const web = await startWeb({ port: WEB_PORT, url: `mqtt://127.0.0.1:${PORT}`, user: USER, password: PASSWORD, log: (line) => console.log(now(), line) })
console.log(`MQTT server chạy ở cổng ${PORT}. Trang điều khiển: http://localhost:${WEB_PORT}. Ctrl+C để tắt.`)
process.on('SIGINT', async () => {
  await web.close()
  await broker.close()
  process.exit(0)
})
