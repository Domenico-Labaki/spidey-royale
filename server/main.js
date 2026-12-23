import { createHost } from './host.js'

const host = createHost()
host.http.listen(
  Number(process.env.PORT || 8787),
  process.env.RENDER ? '0.0.0.0' : '127.0.0.1',
  () => {
    console.log('Arena listening on', host.http.address().port)
    setInterval(host.tick, 1000 / 30)
  },
)
