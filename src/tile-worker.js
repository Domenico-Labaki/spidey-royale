import { readRegion } from './regions.js'
import { districtCanvas } from './tile-paint.js'

// A district can contain thousands of small roofs. Transfer the two finished
// bitmaps without copying their pixels into the animation loop.
self.onmessage = ({ data: { region, bytes } }) => {
  const tile = readRegion(region, bytes)
  const ground = districtCanvas(tile).transferToImageBitmap()
  const radar = districtCanvas(tile, true).transferToImageBitmap()
  self.postMessage({ ground, radar }, [ground, radar])
}
