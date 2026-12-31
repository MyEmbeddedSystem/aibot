// Kiểm tra kịch bản trước khi gửi. Giao thức đầy đủ: ../docs/MQTT.md
export const FACES = ['neutral', 'happy', 'angry', 'sad', 'surprised', 'sleepy', 'left', 'right', 'up',
  'laugh', 'dizzy', 'silly', 'squint', 'cheeky', 'love']
export const SCREENS = ['eyes', 'text', 'pong', 'snake', 'stars']
export const MOVES = ['nudge_forward', 'nudge_back', 'turn_left', 'turn_right', 'wiggle', 'shake', 'dance',
  'spin_left', 'spin_right', 'circle_left', 'circle_right', 'zigzag']
export const SCRIPT_MS = 5000 // bằng nhịp gửi
const STEP_MAX = 8, STEP_MIN_MS = 200, TEXT_MAX = 60
const KEYS = ['screen', 'face', 'text', 'blink', 'wink', 'move', 'amount', 'ms']

// Font trên màn chỉ có ASCII: "Xin chào" -> "Xin chao"
export const toAscii = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim()

const whole = (value, low, high) => Number.isInteger(value) && value >= low && value <= high

function checkStep(step, where) {
  const need = (ok, message) => { if (!ok) throw new Error(`${where}: ${message}`) }
  need(step && typeof step === 'object', 'bước phải là object')
  for (const key of Object.keys(step)) need(KEYS.includes(key), `không có trường "${key}"`)
  const oneOf = (key, list) => need(step[key] === undefined || list.includes(step[key]), `${key} phải là một trong: ${list.join(', ')}`)
  oneOf('screen', SCREENS)
  oneOf('face', FACES)
  oneOf('move', MOVES)
  need(whole(step.ms, STEP_MIN_MS, SCRIPT_MS), `ms phải là số nguyên ${STEP_MIN_MS}-${SCRIPT_MS}`)
  need(step.blink === undefined || whole(step.blink, 1, 3), 'blink phải từ 1 đến 3')
  need(step.wink === undefined || typeof step.wink === 'boolean', 'wink phải là true/false')
  need(step.amount === undefined || whole(step.amount, 1, 3), 'amount phải từ 1 đến 3')
  need(!step.face || !step.screen || step.screen === 'eyes', 'face chỉ dùng với screen "eyes"')
  need((step.screen === 'text') === (step.text !== undefined), 'screen "text" phải đi cùng text')
  if (step.text === undefined) return step
  const text = toAscii(String(step.text))
  need(text && text.length <= TEXT_MAX, `text phải dài 1-${TEXT_MAX} ký tự`)
  return { ...step, text }
}

// JSON là mảng kịch bản, mỗi kịch bản là mảng bước
export function parseScripts(json) {
  const scripts = JSON.parse(json.replace(/^\uFEFF/, ''))
  if (!Array.isArray(scripts) || !scripts.length) throw new Error('Cần một mảng kịch bản')
  return scripts.map((steps, i) => {
    const where = `Kịch bản ${i + 1}`
    if (!Array.isArray(steps) || !whole(steps.length, 1, STEP_MAX)) throw new Error(`${where}: cần 1-${STEP_MAX} bước`)
    const clean = steps.map((step, j) => checkStep(step, `${where}, bước ${j + 1}`))
    const total = clean.reduce((sum, s) => sum + s.ms, 0)
    if (total > SCRIPT_MS) throw new Error(`${where}: dài ${total} ms, tối đa ${SCRIPT_MS} ms`)
    return clean
  })
}
