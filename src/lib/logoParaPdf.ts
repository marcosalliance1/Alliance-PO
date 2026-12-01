// Carrega uma imagem (url do bundle) e devolve um PNG pequeno em base64 para embutir no PDF
// (o logo original tem 1090 px e deixaria o PDF com vários MB). Falha → null e o PDF sai sem logo.
export async function carregarLogoParaPdf(url: string, largura = 360): Promise<string | null> {
  try {
    const blob = await (await fetch(url)).blob()
    const bmp = await createImageBitmap(blob)
    const escala = Math.min(1, largura / bmp.width)
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(bmp.width * escala))
    c.height = Math.max(1, Math.round(bmp.height * escala))
    const ctx = c.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bmp, 0, 0, c.width, c.height)
    return c.toDataURL('image/png')
  } catch {
    return null
  }
}
