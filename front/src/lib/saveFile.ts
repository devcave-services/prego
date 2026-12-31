/** Hands a file over to the browser, which downloads it. */
export function saveFile(content: Blob, name: string): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content)
  link.download = name
  link.click()
  // Some browsers only read it after the click...
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
