import { defineConfig } from 'vite'
import terrain from './src/terrain.json' with { type: 'json' }

// Keep the authoritative polygons as readable coordinates. For delivery, encode
// each corner relative to the previous one so neighboring walls compress well.
// One independent module per chunk lets Pages cache unchanged city geometry.
const size = 6600
const prefix = '\0nyc-footprints-'
const chunks = Math.ceil(terrain.buildings.length / size)
export default defineConfig({
  plugins: [
    {
      name: 'pack-manhattan',
      apply: 'build',
      enforce: 'pre',
      resolveId(id) {
        if (id === './terrain.json') return prefix + 'index'
        if (id.startsWith('nyc-footprints-')) return '\0' + id
      },
      load(id) {
        if (!id.startsWith(prefix)) return
        const index = id.slice(prefix.length)
        if (index === 'index') {
          const { buildings, ...rest } = terrain
          const pieces = Array.from({ length: chunks }, (_, i) => 'list' + i)
          return (
            pieces
              .map(
                (name, i) =>
                  'import ' + name + ' from "nyc-footprints-' + i + '"',
              )
              .join('\n') +
            '\nconst map=' +
            JSON.stringify(rest) +
            '\nmap.buildings=[].concat(' +
            pieces.join(',') +
            ')\nexport default map'
          )
        }
        const start = Number(index) * size
        const packed = terrain.buildings
          .slice(start, start + size)
          .map(([x, z, h, ...p]) => [
            x,
            z,
            h,
            ...p.map((v, i) => v - (i < 2 ? (i ? z : x) : p[i - 2])),
          ])
        return (
          'const rows=JSON.parse(' +
          JSON.stringify(JSON.stringify(packed)) +
          ')\n' +
          'for (const row of rows){row[3]+=row[0];row[4]+=row[1];for(let i=5;i<row.length;i++)row[i]+=row[i-2]}\nexport default rows'
        )
      },
    },
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'renderer', test: /node_modules\/three\// },
            { name: 'streets', test: /\/roads\.json$/ },
            {
              name: 'shore',
              test: /\/(lakes|outer-coast|neighborhoods)\.json$/,
            },
            ...Array.from({ length: chunks }, (_, i) => ({
              name: 'manhattan-' + i,
              test: (id) => id === prefix + i,
            })),
          ],
        },
      },
    },
  },
})
