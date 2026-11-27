import type { NightVisionPreset } from '../types';

export function getNightVisionCssFilter(preset: NightVisionPreset, irGain: number): string {
  const safeGain = Math.max(1, Math.min(3.5, irGain));
  switch (preset) {
    case 'ir-green':
      // High-gain monochrome mapped into phosphor green infrared spectrum
      return `brightness(${safeGain.toFixed(2)}) contrast(${(1.25 + (safeGain - 1) * 0.22).toFixed(2)}) grayscale(100%) sepia(100%) hue-rotate(82deg) saturate(215%)`;
    case 'ir-mono':
      // High-contrast monochrome IR CCTV look
      return `brightness(${safeGain.toFixed(2)}) contrast(${(1.35 + (safeGain - 1) * 0.25).toFixed(2)}) grayscale(100%)`;
    case 'low-light':
      // Preserves natural color while boosting dark-room shadows
      return `brightness(${(1 + (safeGain - 1) * 0.85).toFixed(2)}) contrast(${(1.12 + (safeGain - 1) * 0.14).toFixed(2)}) saturate(110%)`;
    case 'off':
    default:
      return 'none';
  }
}

export function captureVideoSnapshot(
  video: HTMLVideoElement,
  preset: NightVisionPreset,
  irGain: number,
  maxWidth = 480,
): string | undefined {
  if (!video.videoWidth || !video.videoHeight) return undefined;
  const scale = Math.min(1, maxWidth / video.videoWidth);
  const w = Math.max(160, Math.round(video.videoWidth * scale));
  const h = Math.max(120, Math.round(video.videoHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  ctx.filter = getNightVisionCssFilter(preset, irGain);
  ctx.drawImage(video, 0, 0, w, h);
  ctx.filter = 'none';

  // Subtle timestamp imprint on snapshot
  ctx.fillStyle = 'rgba(9, 12, 16, 0.72)';
  ctx.fillRect(0, h - 22, w, 22);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '11px monospace';
  ctx.fillText(new Date().toLocaleTimeString(), 8, h - 7);

  return canvas.toDataURL('image/jpeg', 0.72);
}
