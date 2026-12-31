'use client';

import React, { useMemo } from 'react';
import qrcodeFactory from '@/lib/qrcodeGenerator';

function resolveQrFactory() {
  if (typeof qrcodeFactory === 'function') return qrcodeFactory;
  if (qrcodeFactory && typeof qrcodeFactory.default === 'function') return qrcodeFactory.default;
  return null;
}

export function generateQrDataUrl(value = '', cellSize = 8, margin = 4) {
  const text = String(value || '').trim();
  if (!text) return '';
  const factory = resolveQrFactory();
  if (!factory) return '';
  try {
    const qr = factory(0, 'M');
    qr.addData(text);
    qr.make();
    if (typeof qr.createSvgTag === 'function') {
      const svgRaw = qr.createSvgTag({ cellSize, margin, scalable: true });
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgRaw)}`;
    }
    return qr.createDataURL(cellSize, margin);
  } catch (err) {
    console.warn('[QrCodeImage] Could not generate QR:', err);
    return '';
  }
}

export function generateQrPngDataUrl(value = '', size = 512) {
  const text = String(value || '').trim();
  if (!text) return '';
  const factory = resolveQrFactory();
  if (!factory) return '';
  try {
    const qr = factory(0, 'M');
    qr.addData(text);
    qr.make();
    if (typeof document !== 'undefined') {
      const count = qr.getModuleCount();
      const pad = Math.max(16, Math.round(size * 0.08));
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      const cell = (size - pad * 2) / count;
      ctx.fillStyle = '#0a0f24';
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(
              Math.floor(pad + c * cell),
              Math.floor(pad + r * cell),
              Math.ceil(cell),
              Math.ceil(cell)
            );
          }
        }
      }
      return canvas.toDataURL('image/png');
    }
    return qr.createDataURL(8, 4);
  } catch {
    return generateQrDataUrl(value, 8, 4);
  }
}

export default function QrCodeImage({ value = '', size = 180, alt = 'Ticket QR Code', className = '', style = {} }) {
  const dataUrl = useMemo(() => generateQrDataUrl(value, 6, 4), [value]);

  if (!dataUrl) {
    return (
      <div
        style={{
          width: size,
          height: size,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f1f5f9',
          color: '#64748b',
          borderRadius: 12,
          fontSize: '0.72rem',
          ...style,
        }}
      >
        QR unavailable
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={alt}
      className={className}
      style={{
        display: 'block',
        width: size,
        height: size,
        background: '#ffffff',
        borderRadius: 12,
        padding: 6,
        boxSizing: 'border-box',
        border: '1px solid rgba(15,23,42,0.12)',
        ...style,
      }}
    />
  );
}
