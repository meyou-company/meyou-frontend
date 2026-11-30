import { api, apiPath } from './api';

function uploadPost(path, body, signal, onUploadProgress) {
  return api.post(apiPath(path), body, { signal, onUploadProgress });
}

function uploadGet(path, signal) {
  return api.get(apiPath(path), { signal });
}

function uploadPatch(path, body, signal) {
  return api.patch(apiPath(path), body, { signal });
}

function uploadDelete(path, signal) {
  return api.delete(apiPath(path), { signal });
}

function idempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function cloudinaryDirectUpload(presign, file, { signal, onProgress } = {}) {
  const form = new FormData();
  const fields = presign.uploadFields ?? presign.upload_fields ?? {};
  Object.entries(fields).forEach(([key, value]) => {
    if (value != null) form.append(key, String(value));
  });
  form.append('file', file);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', presign.uploadUrl ?? presign.upload_url);
    if (signal) {
      signal.addEventListener('abort', () => {
        xhr.abort();
        reject(new DOMException('Aborted', 'AbortError'));
      });
    }
    xhr.upload.onprogress = (evt) => {
      if (!evt.lengthComputable) return;
      onProgress?.(evt.loaded / evt.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText || '{}'));
      } else {
        reject(new Error(`Cloudinary upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Cloudinary upload network error'));
    xhr.send(form);
  });
}

export const musicUploadApi = {
  idempotencyKey,

  async initUpload(body, signal) {
    const { data } = await uploadPost('/music/me/uploads', body, signal);
    return data;
  },

  async listUploads(params, signal) {
    const { data } = await api.get(apiPath('/music/me/uploads'), { params, signal });
    return data;
  },

  async getUpload(trackId, signal) {
    const { data } = await uploadGet(`/music/me/uploads/${trackId}`, signal);
    return data;
  },

  async confirmUpload(trackId, body, signal) {
    const { data } = await uploadPost(`/music/me/uploads/${trackId}/confirm`, body, signal);
    return data;
  },

  async cancelUpload(trackId, signal) {
    const { data } = await uploadPost(`/music/me/uploads/${trackId}/cancel`, {}, signal);
    return data;
  },

  async presignCover(trackId, signal) {
    const { data } = await uploadPost(`/music/me/uploads/${trackId}/cover/presign`, {}, signal);
    return data;
  },

  async bindCover(trackId, body, signal) {
    const { data } = await uploadPost(`/music/me/uploads/${trackId}/cover`, body, signal);
    return data;
  },

  async patchUpload(trackId, body, signal) {
    const { data } = await uploadPatch(`/music/me/uploads/${trackId}`, body, signal);
    return data;
  },

  async deleteUpload(trackId, signal) {
    const { data } = await uploadDelete(`/music/me/uploads/${trackId}`, signal);
    return data;
  },

  async resubmit(trackId, signal) {
    const { data } = await uploadPost(`/music/me/uploads/${trackId}/resubmit`, {}, signal);
    return data;
  },

  cloudinaryDirectUpload,
};