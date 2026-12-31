// Gửi ảnh 320x240 RGB565 (thấp trước) tới robot, mỗi gói 2 hàng.
const WIDTH = 320, HEIGHT = 240, ROW_BYTES = WIDTH * 2, ROWS_PER_PART = 2
export const IMAGE_BYTES = ROW_BYTES * HEIGHT

export async function sendImage(client, image) {
  if (image.length !== IMAGE_BYTES) throw new Error('ảnh phải là 320x240 RGB565')
  for (let y = 0; y < HEIGHT; y += ROWS_PER_PART) {
    const row = Buffer.alloc(2)
    row.writeUInt16LE(y)
    await client.publishAsync('aibot/image', Buffer.concat([row, image.subarray(y * ROW_BYTES, (y + ROWS_PER_PART) * ROW_BYTES)]))
  }
}

// crop: "x,y,rộng,cao" theo ảnh gốc; bỏ trống thì cắt giữa cho vừa màn
export async function loadImage(file, crop) {
  const { default: sharp } = await import('sharp')
  let image = sharp(file).rotate()
  if (crop) {
    const [left, top, width, height] = crop.split(',').map(Number)
    image = image.extract({ left, top, width, height })
  }
  const { data } = await image.resize(WIDTH, HEIGHT, { fit: 'cover' }).flatten({ background: '#000' }).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
  const out = Buffer.alloc(IMAGE_BYTES)
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    out.writeUInt16LE((data[i * 3] >> 3) << 11 | (data[i * 3 + 1] >> 2) << 5 | data[i * 3 + 2] >> 3, i * 2)
  }
  return out
}
