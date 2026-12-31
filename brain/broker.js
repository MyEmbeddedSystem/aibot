// MQTT server cho robot, kèm tín hiệu UDP để robot tự tìm ra PC dù IP thay đổi.
import dgram from 'node:dgram'
import net from 'node:net'
import os from 'node:os'
import { Aedes } from 'aedes'

const BEACON_PORT = 4210

const broadcastAddresses = () =>
  Object.values(os.networkInterfaces()).flat()
    .filter((i) => i.family === 'IPv4' && !i.internal)
    .map((i) => {
      const mask = i.netmask.split('.').map(Number)
      return i.address.split('.').map((part, n) => (Number(part) & mask[n]) | (~mask[n] & 255)).join('.')
    })

export async function startBroker({ port, user, password, beacon = true, log = () => {} }) {
  const aedes = await Aedes.createBroker()
  aedes.authenticate = (client, name, pass, done) => done(null, name === user && pass?.toString() === password)

  aedes.on('client', (c) => log(`+ ${c.id}`))
  aedes.on('clientDisconnect', (c) => log(`- ${c.id}`))
  aedes.on('publish', (p, c) => c && log(`${c.id} ${p.topic}: ${p.payload}`))

  const server = net.createServer(aedes.handle)
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, resolve))

  let timer, socket
  if (beacon) {
    socket = dgram.createSocket('udp4')
    socket.on('error', (e) => console.error('Không phát được tín hiệu UDP:', e.message))
    socket.bind(() => {
      socket.setBroadcast(true)
      const send = () => { for (const ip of broadcastAddresses()) socket.send('aibot-mqtt', BEACON_PORT, ip, () => {}) }
      send()
      timer = setInterval(send, 2000)
    })
  }

  return {
    port: server.address().port,
    close: async () => {
      clearInterval(timer)
      socket?.close()
      await new Promise((resolve) => aedes.close(resolve))
      await new Promise((resolve) => server.close(resolve))
    },
  }
}
