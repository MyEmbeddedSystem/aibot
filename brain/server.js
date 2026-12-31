// Chạy MQTT server và in lại mọi thứ đi qua: npm start
import { startBroker } from './broker.js'
import { PASSWORD, PORT, USER } from './config.js'

const broker = await startBroker({
  port: PORT, user: USER, password: PASSWORD,
  log: (line) => console.log(new Date().toLocaleTimeString('vi-VN'), line),
})
console.log(`MQTT server chạy ở cổng ${PORT}. Ctrl+C để tắt.`)
process.on('SIGINT', async () => {
  await broker.close()
  process.exit(0)
})
