import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib'
for (const file of readdirSync('dist/assets/models').filter((f) => f.endsWith('.glb'))) {
  const path = 'dist/assets/models/' + file
  const original = readFileSync(path)
  const buffer = brotliCompressSync(original, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
  if (!original.equals(brotliDecompressSync(buffer))) throw Error('Invalid model compression')
  writeFileSync(path + '.br', buffer)
  console.log(file, original.length, 'bytes / Brotli', buffer.length)
}
