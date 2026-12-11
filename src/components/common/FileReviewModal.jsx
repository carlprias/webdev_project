import { useEffect, useState } from 'react';
import Modal from './Modal';
import api from '../../services/api';

/** Fetches a file as a blob before previewing it so attachment headers never trigger navigation/download. */
export default function FileReviewModal({ title, url, file, fileName = '', onClose }) {
  const [state, setState] = useState({ url: '', type: file?.type || '', loading: true, error: '' });
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    const load = async () => {
      try {
        const blob = file || (await api.get(url, { responseType: 'blob' })).data;
        if (typeof URL.createObjectURL === 'function') {
          objectUrl = URL.createObjectURL(blob);
          if (active) setState({ url: objectUrl, type: blob.type || '', loading: false, error: '' });
        } else {
          const reader = new FileReader();
          reader.onload = () => {
            if (active) setState({ url: String(reader.result || ''), type: blob.type || '', loading: false, error: '' });
          };
          reader.onerror = () => {
            if (active) setState({ url: '', type: '', loading: false, error: 'This file could not be loaded for review.' });
          };
          reader.readAsDataURL(blob);
        }
      } catch {
        if (active) setState({ url: '', type: '', loading: false, error: 'This file could not be loaded for review.' });
      }
    };
    load();
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url, file]);

  const ext = (fileName || file?.name || url || '').split(/[?#]/)[0].split('.').pop()?.toLowerCase();
  const image = state.type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
  const pdf = state.type === 'application/pdf' || ext === 'pdf';
  return <Modal title={title} onClose={onClose} wide>
    {state.loading ? <p>Loading preview…</p> : state.error ? <p className="field-error">{state.error}</p> : (pdf || image)
      ? <iframe className="resume-review-frame" src={`${state.url}#toolbar=0`} title={title} />
      : <p>This file type cannot be previewed in the browser. Use the separate Download button if you want to open it in another app.</p>}
  </Modal>;
}
