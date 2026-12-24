import { createHost } from './host.js'
import { runClock } from './clock.js'
import { mapForRooms } from './regions.js'

const host = createHost()
const refresh = mapForRooms(host.rooms, { stream: true })
let frame = 0
host.http.listen(
  Number(process.env.PORT || 8787),
  process.env.RENDER ? '0.0.0.0' : '127.0.0.1',
  () => {
    console.log('Arena listening on', host.http.address().port)
    runClock(() => {
      if (frame++ % 10 === 0) refresh()
      host.tick()
    })
  },
)
