import { readRegion } from './tile-format.js'
import { districtCanvas, initShore } from './tile-paint.js'

// A district can contain thousands of small roofs. Transfer the two finished
// bitmaps without copying their pixels into the animation loop.
self.onmessage = ({ data: { region, bytes, outerShore, lakes } }) => {
  if (outerShore) return initShore(outerShore, lakes)
  const tile = readRegion(region, bytes)
  const ground = districtCanvas(tile).transferToImageBitmap()
  const radar = districtCanvas(tile, true).transferToImageBitmap()
  self.postMessage({ ground, radar }, [ground, radar])
}
