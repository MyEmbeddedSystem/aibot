import { readFileSync } from 'node:fs'

// Một chỗ duy nhất giữ mật khẩu: firmware/platformio.ini
const ini = readFileSync(new URL('../firmware/platformio.ini', import.meta.url), 'utf8')
export const PORT = 1883
export const USER = 'aibot'
export const PASSWORD = ini.match(/^mqtt_pass\s*=\s*(\S+)/m)?.[1]
if (!PASSWORD) throw new Error('Không thấy mqtt_pass trong firmware/platformio.ini')
