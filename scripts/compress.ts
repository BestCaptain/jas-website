import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { promisify } from 'node:util'
import { brotliCompress, brotliDecompressSync, constants } from 'node:zlib'
const brotli = promisify(brotliCompress)
await Promise.all(
  readdirSync('dist/assets/models')
    .filter((f) => f.endsWith('.glb'))
    .map(async (file) => {
      const path = 'dist/assets/models/' + file
      const original = readFileSync(path)
      const buffer = await brotli(original, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })
      if (!original.equals(brotliDecompressSync(buffer))) throw Error('Invalid model compression')
      writeFileSync(path + '.br', buffer)
      console.log(file, original.length, 'bytes / Brotli', buffer.length)
    }),
)
