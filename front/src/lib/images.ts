/** Shrinks a picture so its longest side is at most `max` pixels, as WebP or JPEG; keeps the original when it can't be read. */
export async function shrinkImage(file: Blob, max: number, type: 'image/webp' | 'image/jpeg' = 'image/webp'): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap)
    return file

  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')!
  // JPEG has no transparency: without this, it turns black...
  if (type === 'image/jpeg') {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  return await new Promise(resolve => canvas.toBlob(blob => resolve(blob ?? file), type, 0.88))
}

/** Average colour of a picture, as #rrggbb. */
export async function averageColor(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file, { resizeWidth: 16, resizeHeight: 16, resizeQuality: 'high' }).catch(() => null)
  if (!bitmap)
    return null

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 16
  const context = canvas.getContext('2d')!
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  const { data } = context.getImageData(0, 0, 16, 16)
  const sum = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4)
    sum.forEach((_, c) => (sum[c]! += data[i + c]!))

  return `#${sum.map(total => Math.round(total / 256).toString(16).padStart(2, '0')).join('')}`
}
