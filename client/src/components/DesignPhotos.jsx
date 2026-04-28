import React, { useEffect, useState, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import { uploadImage, updateImageCaption, deleteImage, getImageUrl } from '../api/images.js';

function CameraIcon() {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

function Lightbox({ images, index, onClose, onPrev, onNext }) {
  const img = images[index];
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onPrev();
      if (e.key === 'ArrowRight') onNext();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose, onPrev, onNext]);

  return (
    <div className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center" onClick={onClose}>
      <button className="absolute top-4 right-4 text-white/80 hover:text-white text-3xl font-light leading-none" onClick={onClose}>×</button>
      {index > 0 && (
        <button className="absolute left-4 text-white/70 hover:text-white text-4xl font-light" onClick={e => { e.stopPropagation(); onPrev(); }}>‹</button>
      )}
      {index < images.length - 1 && (
        <button className="absolute right-4 text-white/70 hover:text-white text-4xl font-light" onClick={e => { e.stopPropagation(); onNext(); }}>›</button>
      )}
      <div className="flex flex-col items-center gap-3 max-w-4xl max-h-[90vh] px-16" onClick={e => e.stopPropagation()}>
        <img
          src={getImageUrl(img.filename)}
          alt={img.caption || img.original_name}
          className="max-h-[80vh] max-w-full object-contain rounded shadow-2xl"
        />
        {img.from_structure ? (
          <span className="text-xs px-2 py-0.5 rounded-full bg-teal-900/50 text-teal-200">From Structure Calculator</span>
        ) : null}
        {img.caption && <p className="text-white/80 text-sm text-center">{img.caption}</p>}
        <p className="text-white/40 text-xs">{index + 1} / {images.length}</p>
      </div>
    </div>
  );
}

/**
 * DesignPhotos — reusable image gallery with upload.
 *
 * Props:
 *   fetchFn       async () => image[]  — called to load images
 *   uploadParams  object | null        — { temp_key } or { entity_type, entity_id }
 *                                        null = read-only (no upload)
 *   readOnly      bool                 — hide all editing controls
 */
export default function DesignPhotos({ fetchFn, uploadParams, readOnly = false }) {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [editingCaption, setEditingCaption] = useState(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const fileInputRef = useRef(null);

  const load = useCallback(async () => {
    if (!fetchFn) return;
    setLoading(true);
    try { setImages(await fetchFn()); }
    catch (_) {}
    finally { setLoading(false); }
  }, [fetchFn]);

  useEffect(() => { load(); }, [load]);

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      for (const file of files) {
        await uploadImage(uploadParams, file);
      }
      await load();
      toast.success(`${files.length} photo${files.length > 1 ? 's' : ''} uploaded`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (img, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this photo?')) return;
    try {
      await deleteImage(img.id);
      setImages(prev => prev.filter(i => i.id !== img.id));
      if (lightboxIdx !== null && lightboxIdx >= images.length - 1) setLightboxIdx(null);
      toast.success('Photo deleted');
    } catch (err) { toast.error(err.message); }
  };

  const handleSaveCaption = async (id) => {
    try {
      await updateImageCaption(id, captionDraft);
      setImages(prev => prev.map(i => i.id === id ? { ...i, caption: captionDraft } : i));
      setEditingCaption(null);
    } catch (err) { toast.error(err.message); }
  };

  const canUpload = !readOnly && !!uploadParams;

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-slate-700 flex items-center gap-2">
          <CameraIcon />
          Design Photos
          {images.length > 0 && (
            <span className="text-xs font-normal text-slate-400">({images.length})</span>
          )}
        </h3>
        {canUpload && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors disabled:opacity-50"
          >
            {uploading ? 'Uploading…' : '＋ Add Photos'}
          </button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={handleUpload}
        />
      </div>

      {loading ? (
        <div className="text-slate-400 text-xs">Loading photos…</div>
      ) : images.length === 0 ? (
        <div className="text-slate-300 text-sm text-center py-6 border-2 border-dashed border-slate-200 rounded-lg">
          {readOnly ? 'No photos' : 'No photos yet'}
          {canUpload && <span> — click <strong>Add Photos</strong> to upload</span>}
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
          {images.map((img, idx) => {
            const isInherited = !!img.from_structure;
            const canEdit = !readOnly && !isInherited;
            return (
              <div key={img.id} className="group relative">
                <div
                  className="aspect-square rounded-lg overflow-hidden bg-slate-100 cursor-pointer border border-slate-200 hover:border-teal-400 transition-colors"
                  onClick={() => setLightboxIdx(idx)}
                >
                  <img
                    src={getImageUrl(img.filename)}
                    alt={img.caption || img.original_name}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  {isInherited && (
                    <div className="absolute bottom-0 left-0 right-0 bg-teal-700/70 text-white text-[9px] font-semibold text-center py-0.5 leading-tight">
                      Structure
                    </div>
                  )}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={(e) => handleDelete(img, e)}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-500 text-white text-xs font-bold leading-none opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                  >
                    ×
                  </button>
                )}
                {/* Caption */}
                {editingCaption === img.id ? (
                  <div className="mt-1 flex gap-1">
                    <input
                      autoFocus
                      className="input text-xs py-0.5 flex-1"
                      value={captionDraft}
                      onChange={e => setCaptionDraft(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleSaveCaption(img.id);
                        if (e.key === 'Escape') setEditingCaption(null);
                      }}
                    />
                    <button type="button" onClick={() => handleSaveCaption(img.id)} className="text-teal-600 text-xs font-semibold">✓</button>
                  </div>
                ) : (
                  <p
                    className={`text-xs text-slate-400 mt-1 truncate ${canEdit ? 'cursor-pointer hover:text-teal-600' : ''}`}
                    title={img.caption || (canEdit ? 'Click to add caption' : '')}
                    onClick={canEdit ? () => { setEditingCaption(img.id); setCaptionDraft(img.caption || ''); } : undefined}
                  >
                    {img.caption || (canEdit && <span className="text-slate-300 italic">Add caption…</span>)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {lightboxIdx !== null && (
        <Lightbox
          images={images}
          index={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          onPrev={() => setLightboxIdx(i => Math.max(0, i - 1))}
          onNext={() => setLightboxIdx(i => Math.min(images.length - 1, i + 1))}
        />
      )}
    </div>
  );
}
