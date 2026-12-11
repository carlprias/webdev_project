import { useEffect, useId, useRef, useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
import FileReviewModal from '../common/FileReviewModal';
import { parseApiError } from '../../utils/errors';

/** Pick a file, check type and size in the browser, then upload it. The server re-validates everything. */
export default function FileUploadField({ label, accept, extensions, maxMB, hint, onUpload, uploadLabel = 'Upload', children, inputId, cropImage = false, allowReviewSelected = false }) {
  const id = useId();
  const input = useRef(null);
  const cropCanvas = useRef(null);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [reviewUrl, setReviewUrl] = useState('');
  const [showReview, setShowReview] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [horizontal, setHorizontal] = useState(50);
  const [vertical, setVertical] = useState(50);
  useEffect(() => () => {
    if (previewUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(previewUrl);
    if (reviewUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(reviewUrl);
  }, [previewUrl, reviewUrl]);
  useEffect(() => {
    if (!cropImage || !previewUrl || !cropCanvas.current) return;
    const image = new Image();
    image.onload = () => drawSquareCrop(cropCanvas.current, image, zoom, horizontal, vertical);
    image.src = previewUrl;
  }, [cropImage, previewUrl, zoom, horizontal, vertical]);

  const choose = (e) => {
    const f = e.target.files?.[0];
    setSuccess('');
    if (!f) { setFile(null); return; }
    const ext = `.${f.name.split('.').pop().toLowerCase()}`;
    if (!extensions.includes(ext)) { setError(`Choose a ${extensions.join(', ')} file.`); setFile(null); e.target.value = ''; return; }
    if (f.size > maxMB * 1024 * 1024) { setError(`File is too large. The limit is ${maxMB} MB.`); setFile(null); e.target.value = ''; return; }
    setError('');
    if (previewUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(previewUrl);
    if (reviewUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(reviewUrl);
    setFile(f);
    if (typeof URL.createObjectURL === 'function') {
      if (cropImage) setPreviewUrl(URL.createObjectURL(f));
      if (allowReviewSelected) setReviewUrl(URL.createObjectURL(f));
    }
  };

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      let uploadFile = file;
      if (cropImage && previewUrl) uploadFile = await cropSquare(file, previewUrl, zoom, horizontal, vertical);
      const message = await onUpload(uploadFile);
      setSuccess(message || 'Uploaded.');
      setFile(null);
      if (previewUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
      if (reviewUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(reviewUrl);
      setReviewUrl('');
      if (input.current) input.current.value = '';
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field">
      <span className="label">{label}</span>
      {children}
      <div className="upload-row">
        <input id={inputId || id} ref={input} className="sr-only" type="file" accept={accept} aria-label={label} onChange={choose} />
        <label htmlFor={inputId || id} className="btn btn-secondary btn-sm">Choose file</label>
        <span className="upload-name" aria-live="polite">{file ? file.name : 'No file chosen'}</span>
        <Button small loading={busy} disabled={!file} onClick={submit}>{uploadLabel}</Button>
      </div>
      {allowReviewSelected && reviewUrl && <p><button type="button" className="link-button" onClick={() => setShowReview(true)}>View selected file</button></p>}
      {showReview && reviewUrl && <FileReviewModal title={`Review ${file?.name || 'selected file'}`} file={file} fileName={file?.name} onClose={() => setShowReview(false)} />}
      {cropImage && previewUrl && <div className="photo-crop-editor">
        <div className="photo-crop-window"><canvas ref={cropCanvas} width="112" height="112" role="img" aria-label="Profile photo crop preview" /></div>
        <div className="photo-crop-controls">
          <label>Zoom <input type="range" min="1" max="3" step="0.05" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>
          <label>Horizontal <input type="range" min="0" max="100" value={horizontal} onChange={(e) => setHorizontal(Number(e.target.value))} /></label>
          <label>Vertical <input type="range" min="0" max="100" value={vertical} onChange={(e) => setVertical(Number(e.target.value))} /></label>
        </div>
      </div>}
      {hint && <p className="field-hint">{hint}</p>}
      <Alert type="error">{error}</Alert>
      <Alert type="success">{success}</Alert>
    </div>
  );
}

function cropSquare(file, src, zoom, horizontal, vertical) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 512;
      drawSquareCrop(canvas, image, zoom, horizontal, vertical);
      canvas.toBlob((blob) => blob ? resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' })) : reject(new Error('Could not crop this image.')), 'image/jpeg', .9);
    };
    image.onerror = () => reject(new Error('Could not read this image.'));
    image.src = src;
  });
}

function drawSquareCrop(canvas, image, zoom, horizontal, vertical) {
  const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
  const sx = (image.naturalWidth - side) * horizontal / 100;
  const sy = (image.naturalHeight - side) * vertical / 100;
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  canvas.getContext('2d').drawImage(image, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
}
