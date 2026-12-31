'use client';

import React, { useState } from 'react';
import { normalizeEditorialImageUrl } from '@/lib/sanitizeHtml';

async function compressImageToDataUrl(file, maxWidth = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        let q = quality;
        let out = canvas.toDataURL('image/jpeg', q);
        // Step down gently if still over ~550KB base64 budget (~400KB binary)
        while (out.length > 740000 && q > 0.45) {
          q -= 0.1;
          out = canvas.toDataURL('image/jpeg', q);
        }
        resolve(out);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function EventCoverUploader({ value = '', onChange, user, label = 'Event Cover Image' }) {
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState('');

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadErr('');
    if (!user) {
      setUploadErr('Please sign in first to upload an image.');
      return;
    }
    if (!file.type.startsWith('image/')) {
      setUploadErr('Please select a JPG, PNG, or WebP image.');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const token = await user.getIdToken();
      const res = await fetch('/api/events/upload-cover', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ data_url: dataUrl }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setUploadErr(data.error || 'Upload failed.');
        return;
      }
      onChange?.(data.url);
    } catch (err) {
      setUploadErr(err?.message || 'Could not upload image.');
    } finally {
      setUploading(false);
    }
  };

  const previewUrl = value ? normalizeEditorialImageUrl(value) : '';

  return (
    <div>
      <label className="ec-label" style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: '0.35rem' }}>
        {label}
      </label>
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.62rem 1rem',
            borderRadius: 9,
            background: '#1428FF',
            color: '#fff',
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: uploading ? 'wait' : 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          <i className={`fa-solid ${uploading ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-up'}`} aria-hidden="true" />
          {uploading ? 'Uploading...' : 'Upload Image'}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} disabled={uploading} style={{ display: 'none' }} />
        </label>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder="Or paste image / Google Drive link..."
          style={{
            flex: '1 1 220px',
            minWidth: 0,
            boxSizing: 'border-box',
            background: 'var(--black)',
            border: '1px solid var(--border)',
            color: 'var(--white)',
            borderRadius: 9,
            padding: '0.62rem 0.8rem',
            fontSize: '0.85rem',
            outline: 'none',
          }}
        />
      </div>
      {uploadErr && <div style={{ color: '#f87171', fontSize: '0.74rem', marginTop: '0.35rem' }}>{uploadErr}</div>}
      {previewUrl && (
        <div style={{ marginTop: '0.75rem', borderRadius: 12, overflow: 'hidden', maxHeight: 220, border: '1px solid var(--border)', position: 'relative' }}>
          <img src={previewUrl} alt="Event cover preview" style={{ width: '100%', height: 200, objectFit: 'cover', display: 'block' }} />
          <button
            type="button"
            onClick={() => onChange?.('')}
            aria-label="Remove cover image"
            style={{
              position: 'absolute',
              top: 8,
              right: 8,
              width: 28,
              height: 28,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(0,0,0,0.72)',
              color: '#fff',
              cursor: 'pointer',
              fontSize: '0.8rem',
            }}
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
