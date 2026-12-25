import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LuPaperclip } from 'react-icons/lu';
import { toast } from 'sonner';
import EmojiPickerButton from '../EmojiPicker/EmojiPickerButton';
import profileIcons from '../../constants/profileIcons';
import { useTypingEmitter } from '../../hooks/useTypingEmitter';
import { uploadMessageAttachment } from '../../services/messageMediaUploadApi';
import { forgetChatR2Upload, isUploadCancelled } from '../../services/chatR2UploadApi';
import { getChatMediaDeliveryScope } from '../../utils/chatMediaDeliveryCache';
import { createLocalAttachment } from '../../utils/localAttachmentPreviews';
import { resolveFileMime } from '../../utils/messageAttachmentMedia';
import { getMediaUploadErrorMessage } from '../../utils/getApiErrorMessage';
import MessageComposerAttachmentPreview from './MessageComposerAttachmentPreview';
import {
  fitComposerTextarea,
  isScrollerNearBottom,
  pinScrollerToBottom,
  shouldSendOnEnter,
} from '../../utils/composerTextarea';
import { getLunmeyoItemFromMessage } from '../../constants/lunmeyoCatalog';
import { toLunmeyoToken } from '../../utils/lunmeyoToken';
import {
  acquireVoiceInputStream,
  createVoiceMediaRecorder,
  isVoiceBlobUsable,
  stopMediaStream,
  voiceFileExtensionForMime,
} from '../../utils/voiceMessageRecorder';
import './MessageComposer.scss';

function createPendingAttachment(file) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const mime = resolveFileMime(file);
  let previewUrl = null;
  if (mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/')) {
    previewUrl = URL.createObjectURL(file);
  }
  return { id, file, previewUrl };
}

export default function MessageComposer({
  value,
  onChange,
  onSendPayload,
  sending = false,
  replyTo,
  onCancelReply,
  conversationId,
}) {
  const { t } = useTranslation();
  const { emitTyping, stopTyping } = useTypingEmitter(conversationId);
  const galleryInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const inputRef = useRef(null);
  const [recording, setRecording] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [optimizingPhoto, setOptimizingPhoto] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(null);
  const uploadAbortRef = useRef(null);
  const [pendingAttachments, setPendingAttachments] = useState([]);
  const mediaRecorderRef = useRef(null);
  const recordChunksRef = useRef([]);
  const recordStreamRef = useRef(null);
  const recordMimeRef = useRef('');
  const recordTimerRef = useRef(null);
  const recordStartedAtRef = useRef(0);
  const analyserRafRef = useRef(null);
  const audioContextRef = useRef(null);
  const [recordingMs, setRecordingMs] = useState(0);
  const [voiceLevel, setVoiceLevel] = useState(0);

  const busy = sending || uploadingFile || optimizingPhoto;
  const hasText = Boolean((value ?? '').trim());
  const hasPending = pendingAttachments.length > 0;
  const canSend = (hasText || hasPending) && !busy;

  const syncTextareaHeight = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const scroller = el.closest('.messagesPage__chat')?.querySelector('.messagesPage__messages');
    const pinBottom = isScrollerNearBottom(scroller);
    fitComposerTextarea(el);
    if (pinBottom) pinScrollerToBottom(scroller);
  }, []);

  useLayoutEffect(() => {
    syncTextareaHeight();
  }, [value, conversationId, syncTextareaHeight]);

  useEffect(() => {
    const onResize = () => syncTextareaHeight();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [syncTextareaHeight]);

  const clearPendingAttachments = useCallback((items) => {
    for (const item of items) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
  }, []);

  const resetPendingAttachments = useCallback(() => {
    setPendingAttachments((prev) => {
      clearPendingAttachments(prev);
      return [];
    });
  }, [clearPendingAttachments]);

  useEffect(() => {
    resetPendingAttachments();
    return () => resetPendingAttachments();
  }, [conversationId, resetPendingAttachments]);

  const addPendingFiles = useCallback((files) => {
    if (!files?.length) return;
    const next = Array.from(files).map(createPendingAttachment);
    setPendingAttachments((prev) => [...prev, ...next]);
  }, []);

  const removePendingAttachment = useCallback((id) => {
    setPendingAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  // Only what was sent: during a long upload the user may have opened another chat and picked new files.
  const removeSentAttachments = useCallback(
    (items) => {
      clearPendingAttachments(items);
      const ids = new Set(items.map((item) => item.id));
      setPendingAttachments((prev) => prev.filter((item) => !ids.has(item.id)));
    },
    [clearPendingAttachments],
  );

  const cancelUpload = () => uploadAbortRef.current?.abort();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSend) return;

    stopTyping();

    const text = value?.trim() || '';
    const snapshot = [...pendingAttachments];
    if (text) onChange?.('');

    const uploads = new AbortController();
    const accountScope = getChatMediaDeliveryScope();
    let current = null;

    try {
      if (snapshot.length) {
        uploadAbortRef.current = uploads;
        setUploadingFile(true);
      }
      const uploaded = [];
      for (const [index, item] of snapshot.entries()) {
        current = item;
        uploaded.push(
          await uploadMessageAttachment(item.file, {
            signal: uploads.signal,
            onImagePrepare: (phase) => {
              setOptimizingPhoto(phase === 'decode' || phase === 'optimize');
            },
            onProgress: (share) => {
              setOptimizingPhoto(false);
              // 100 % is for a confirmed upload, not for the last byte on its way.
              setUploadPercent(Math.min(99, Math.floor(((index + share) / snapshot.length) * 100)));
            },
          }),
        );
      }
      current = null;
      if (uploads.signal.aborted || getChatMediaDeliveryScope() !== accountScope) {
        throw Object.assign(new Error('UPLOAD_CANCELLED'), { code: 'UPLOAD_CANCELLED' });
      }

      const attachments = uploaded.map((row) => row.attachment);
      await onSendPayload?.({
        type: uploaded.length ? uploaded[0].type : 'TEXT',
        text: text || undefined,
        attachments: attachments.length ? attachments : undefined,
        ...(uploaded.some((row) => row.local)
          ? {
              localAttachments: uploaded.map((row) =>
                row.local ? createLocalAttachment(row.local) : row.attachment,
              ),
            }
          : {}),
      });

      snapshot.forEach((item) => forgetChatR2Upload(item.file));
      removeSentAttachments(snapshot);
    } catch (err) {
      if (text) onChange?.(text);
      if (!isUploadCancelled(err)) {
        toast.error(getMediaUploadErrorMessage(err, 'messenger.uploadError'), {
          description: current && snapshot.length > 1 ? current.file.name : undefined,
        });
      }
    } finally {
      uploadAbortRef.current = null;
      setUploadingFile(false);
      setUploadPercent(null);
      setOptimizingPhoto(false);
    }
  };

  const handleChange = (e) => {
    onChange?.(e.target.value);
    emitTyping();
  };

  const handleKeyDown = (e) => {
    const coarsePointer =
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
    if (!shouldSendOnEnter(e, { coarsePointer })) return;
    e.preventDefault();
    if (!canSend) return;
    void handleSubmit(e);
  };

  const handleEmojiChange = useCallback(
    (nextValue) => {
      onChange?.(nextValue);
      emitTyping();
    },
    [onChange, emitTyping],
  );

  const handleLunmeyoSelect = useCallback(
    async (item) => {
      if (!item?.id || busy) return;
      stopTyping();
      try {
        await onSendPayload?.({
          type: 'TEXT',
          text: toLunmeyoToken(item.id),
          metadata: { lunmeyoStickerId: item.id },
        });
      } catch (err) {
        toast.error(getMediaUploadErrorMessage(err, 'messenger.uploadError'));
      }
    },
    [busy, onSendPayload, stopTyping],
  );

  const handleFileSelect = (_source) => (e) => {
    const files = e.target.files;
    if (files?.length) {
      addPendingFiles(files);
    }
    e.target.value = '';
  };

  const openFileInput = (inputRef) => {
    inputRef.current?.click();
  };

  const cleanupVoiceRecording = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (analyserRafRef.current) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close?.();
      audioContextRef.current = null;
    }
    stopMediaStream(recordStreamRef.current);
    recordStreamRef.current = null;
    mediaRecorderRef.current = null;
    recordChunksRef.current = [];
    setRecordingMs(0);
    setVoiceLevel(0);
    setRecording(false);
  }, []);

  useEffect(() => () => cleanupVoiceRecording(), [cleanupVoiceRecording]);

  const finalizeRecorderStop = useCallback(
    (discard = false) => {
      const mime = recordMimeRef.current || recordChunksRef.current[0]?.type || 'audio/webm';
      const blob = new Blob(recordChunksRef.current, { type: mime });
      const recordedMs = recordStartedAtRef.current
        ? Math.max(0, Date.now() - recordStartedAtRef.current)
        : 0;
      cleanupVoiceRecording();
      if (discard) return;
      if (!isVoiceBlobUsable(blob)) {
        toast.error(t('messenger.voiceEmptyRecording'));
        return;
      }
      const ext = voiceFileExtensionForMime(mime);
      const file = new File([blob], `voice-${Date.now()}.${ext}`, {
        type: mime || `audio/${ext}`,
      });
      const durationSec = Math.max(0.1, recordedMs / 1000);
      Object.defineProperty(file, 'voiceDurationSec', {
        value: durationSec,
        enumerable: true,
      });
      addPendingFiles([file]);
    },
    [addPendingFiles, cleanupVoiceRecording, t],
  );

  const stopRecording = useCallback(
    (discard = false) => {
      const recorder = mediaRecorderRef.current;
      if (!recorder || recorder.state === 'inactive') {
        if (discard) cleanupVoiceRecording();
        return;
      }
      try {
        recorder.onstop = () => finalizeRecorderStop(discard);
        recorder.stop();
      } catch {
        finalizeRecorderStop(discard);
      }
    },
    [cleanupVoiceRecording, finalizeRecorderStop],
  );

  const startRecording = async () => {
    if (busy || recording) return;

    try {
      const { stream, mimeType } = await acquireVoiceInputStream();
      recordStreamRef.current = stream;
      recordMimeRef.current = mimeType;
      const recorder = createVoiceMediaRecorder(stream, mimeType);
      recordChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data?.size) recordChunksRef.current.push(ev.data);
      };
      recorder.onerror = () => {
        toast.error(t('messenger.voiceRecordingFailed'));
        stopRecording(true);
      };

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) sum += data[i];
          setVoiceLevel(Math.min(1, sum / (data.length * 255 * 0.35)));
          analyserRafRef.current = requestAnimationFrame(tick);
        };
        analyserRafRef.current = requestAnimationFrame(tick);
      }

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      recordStartedAtRef.current = Date.now();
      recordTimerRef.current = setInterval(() => {
        setRecordingMs(Date.now() - recordStartedAtRef.current);
      }, 200);
      setRecording(true);
    } catch (err) {
      if (err?.message === 'VOICE_UNSUPPORTED') {
        toast.error(t('messenger.voiceNotSupported'));
      } else {
        toast.error(t('messenger.voicePermissionDenied'));
      }
      cleanupVoiceRecording();
    }
  };

  const handleVoiceClick = () => {
    if (recording) {
      stopRecording(false);
    } else {
      void startRecording();
    }
  };

  const formatRecordingTime = (ms) => {
    const sec = Math.floor(ms / 1000);
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <form className="msgComposer" onSubmit={handleSubmit}>
      {replyTo ? (
        <div className="msgComposer__replyPreview">
          <div className="msgComposer__replyMeta">
            <span className="msgComposer__replyLabel">{t('messenger.youReplied')}</span>
            <p className="msgComposer__replyText">
              {getLunmeyoItemFromMessage(replyTo)
                ? t('lunmeyo.sticker')
                : replyTo.text || t('messenger.attachmentPreview')}
            </p>
          </div>
          <button
            type="button"
            className="msgComposer__replyCancel"
            onClick={onCancelReply}
            aria-label={t('common.close')}
          >
            ×
          </button>
        </div>
      ) : null}

      <MessageComposerAttachmentPreview
        items={pendingAttachments}
        onRemove={removePendingAttachment}
        disabled={busy}
      />

      <div className="msgComposer__row">
        <div className="msgComposer__inputWrap">
          <textarea
            ref={inputRef}
            className="msgComposer__input"
            rows={1}
            value={value ?? ''}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onBlur={stopTyping}
            placeholder={t('messenger.placeholder')}
            maxLength={4000}
            disabled={busy}
            enterKeyHint="enter"
            aria-label={t('messenger.placeholder')}
          />
          <div className="msgComposer__inputActions">
            <EmojiPickerButton
              inputRef={inputRef}
              value={value ?? ''}
              onChange={handleEmojiChange}
              onSelectLunmeyo={handleLunmeyoSelect}
              variant="inline"
              closeOnSelect
              className="msgComposer__emojiBtn"
              ariaLabel={t('messenger.composer.addEmoji')}
            />
            <button
              type="submit"
              className="msgComposer__send"
              disabled={!canSend}
              aria-label={t('messenger.composer.sendAria')}
            >
              <img src="/icon1/push.png" alt="" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="msgComposer__actions">
          <button
            type="button"
            className={`msgComposer__actionBtn${recording ? ' is-recording' : ''}`}
            onClick={handleVoiceClick}
            disabled={busy}
            aria-label={t('messenger.composer.voiceAria')}
          >
            <MicIcon />
          </button>
          <button
            type="button"
            className="msgComposer__actionBtn"
            onClick={() => openFileInput(cameraInputRef)}
            disabled={busy}
            aria-label={t('messenger.composer.cameraAria')}
          >
            <img src={profileIcons.storyCamera} alt="" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="msgComposer__actionBtn"
            onClick={() => openFileInput(galleryInputRef)}
            disabled={busy}
            aria-label={t('messenger.composer.galleryAria')}
          >
            <img src={profileIcons.storyGallery} alt="" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="msgComposer__actionBtn"
            onClick={() => openFileInput(fileInputRef)}
            disabled={busy}
            aria-label={t('messenger.composer.fileAria')}
          >
            <LuPaperclip size={20} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {optimizingPhoto ? (
        <p className="msgComposer__uploadHint">{t('messenger.optimizingPhoto')}</p>
      ) : null}
      {uploadingFile ? (
        <p className="msgComposer__uploadHint">
          <span
            role="progressbar"
            aria-label={t('messenger.uploading')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={uploadPercent ?? undefined}
          >
            {t('messenger.uploading')}
            {uploadPercent != null ? ` ${uploadPercent}%` : ''}
          </span>
          <button type="button" className="msgComposer__uploadCancel" onClick={cancelUpload}>
            {t('common.cancel')}
          </button>
        </p>
      ) : null}

      {recording ? (
        <div className="msgComposer__voiceRecorder" role="status" aria-live="polite">
          <span className="msgComposer__voiceDot" aria-hidden="true" />
          <span className="msgComposer__voiceLabel">{t('messenger.voiceRecording')}</span>
          <span className="msgComposer__voiceTime">{formatRecordingTime(recordingMs)}</span>
          <span
            className="msgComposer__voiceWave"
            style={{ '--voice-level': voiceLevel }}
            aria-hidden="true"
          />
          <button
            type="button"
            className="msgComposer__voiceCancel"
            onClick={() => stopRecording(true)}
          >
            {t('messenger.voiceCancelRecording')}
          </button>
          <button
            type="button"
            className="msgComposer__voiceDone"
            onClick={() => stopRecording(false)}
          >
            {t('messenger.voiceFinishRecording')}
          </button>
        </div>
      ) : null}

      <div className="msgComposer__fileInputs" aria-hidden="true">
        <input
          ref={cameraInputRef}
          type="file"
          tabIndex={-1}
          className="msgComposer__fileInput"
          accept="image/*"
          capture="environment"
          onChange={handleFileSelect('camera')}
        />
        <input
          ref={galleryInputRef}
          type="file"
          tabIndex={-1}
          className="msgComposer__fileInput"
          accept="image/*"
          multiple
          onChange={handleFileSelect('gallery')}
        />
        <input
          ref={fileInputRef}
          type="file"
          tabIndex={-1}
          className="msgComposer__fileInput"
          accept="*/*"
          multiple
          onChange={handleFileSelect('file')}
        />
      </div>
    </form>
  );
}

function MicIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M19 11a7 7 0 0 1-14 0M12 18v3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
