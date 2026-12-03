import type { CollageSettings } from '../collage'
import { saveMediaFileToDevice, type SaveMediaOutcome } from '../lib/saveMedia'
import type { BoothSession } from '../types'
import { composeCollage } from './collage'
import { composeStrip, releaseCanvas } from './strip'

function flattenForJpeg(rendered: HTMLCanvasElement, format: 'png' | 'jpeg', hasOverlayAsset: boolean): HTMLCanvasElement {
  if (format !== 'jpeg' || !hasOverlayAsset) return rendered
  const flattened = document.createElement('canvas')
  flattened.width = rendered.width
  flattened.height = rendered.height
  const context = flattened.getContext('2d')
  if (!context) return rendered
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, flattened.width, flattened.height)
  context.drawImage(rendered, 0, 0)
  return flattened
}

export async function canvasToBlob(canvas: HTMLCanvasElement, format: 'png' | 'jpeg') {
  const type = format === 'png' ? 'image/png' : 'image/jpeg'
  const quality = format === 'jpeg' ? 0.97 : undefined
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Không thể mã hóa ảnh.')), type, quality)
  })
}

async function downloadCanvas(
  canvas: HTMLCanvasElement,
  format: 'png' | 'jpeg',
  prefix: string,
): Promise<SaveMediaOutcome> {
  const blob = await canvasToBlob(canvas, format)
  const now = new Date()
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('')
  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg'
  const fileName = `${prefix}-${stamp}.${format === 'png' ? 'png' : 'jpg'}`
  const file = new File([blob], fileName, { type: mimeType, lastModified: now.getTime() })
  return saveMediaFileToDevice(file)
}

export async function composeStripBlob(session: BoothSession, format: 'png' | 'jpeg' = 'jpeg') {
  const rendered = await composeStrip(session)
  const canvas = flattenForJpeg(rendered, format, Boolean(session.frame.assetUrl))
  try {
    return await canvasToBlob(canvas, format)
  } finally {
    releaseCanvas(rendered)
    if (canvas !== rendered) releaseCanvas(canvas)
  }
}

export async function downloadStrip(session: BoothSession, format: 'png' | 'jpeg') {
  const rendered = await composeStrip(session)
  const canvas = flattenForJpeg(rendered, format, Boolean(session.frame.assetUrl))
  try {
    return await downloadCanvas(canvas, format, 'photobooth')
  } finally {
    releaseCanvas(rendered)
    if (canvas !== rendered) releaseCanvas(canvas)
  }
}

export async function downloadCollage(session: BoothSession, settings: CollageSettings, format: 'png' | 'jpeg') {
  const canvas = await composeCollage(session, settings)
  try {
    return await downloadCanvas(canvas, format, 'photobooth-collage')
  } finally {
    releaseCanvas(canvas)
  }
}
