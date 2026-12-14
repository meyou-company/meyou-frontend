import { describe, expect, it } from 'vitest';
import { chatR2FileName, findChatR2TypeRule, resolveChatR2Mime } from './chatR2FileType';

const file = (name, type = '', voice) => {
  const f = new File(['x'], name, { type });
  if (voice) Object.defineProperty(f, 'voiceDurationSec', { value: 2 });
  return f;
};

describe('resolveChatR2Mime', () => {
  it.each([
    ['report.pdf', '', 'application/pdf'],
    ['report.docx', 'application/octet-stream', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['data.csv', 'application/vnd.ms-excel', 'text/csv'],
    ['table.xls', 'application/vnd.ms-excel', 'application/vnd.ms-excel'],
    ['notes.md', 'text/markdown', 'text/plain'],
    ['t.tsv', 'text/tab-separated-values', 'text/csv'],
    ['song.m4a', 'audio/mpeg', 'audio/mp4'],
    ['song.m4a', 'audio/aac', 'audio/mp4'],
    ['clip.webm', '', 'video/webm'],
    ['photo.bmp', '', 'image/bmp'],
    ['archive.zip', 'application/zip', 'application/zip'],
    ['unknown', '', 'application/octet-stream'],
  ])('%s reported as "%s" → %s', (name, type, expected) => {
    expect(resolveChatR2Mime(file(name, type))).toBe(expected);
  });

  it('keeps the type of the recorder for a voice message and drops codecs', () => {
    expect(resolveChatR2Mime(file('voice.m4a', 'audio/aac', true))).toBe('audio/aac');
    expect(resolveChatR2Mime(file('voice.webm', 'audio/webm;codecs=opus', true))).toBe('audio/webm');
  });
});

describe('type rules and names', () => {
  it('finds a type by alias and survives a config without aliases', () => {
    const config = {
      types: [
        { mimeType: 'application/pdf', kind: 'file', maxBytes: 1 },
        { mimeType: 'video/mp4', aliases: ['video/x-m4v'], kind: 'video', maxBytes: 1 },
      ],
    };
    expect(findChatR2TypeRule(config, 'video/x-m4v').mimeType).toBe('video/mp4');
    expect(findChatR2TypeRule(config, 'application/zip')).toBeNull();
  });

  it('keeps good names and fixes an extension the API refuses', () => {
    expect(chatR2FileName('звіт.pdf', 'application/pdf')).toBe('звіт.pdf');
    expect(chatR2FileName('voice', 'audio/webm')).toBe('voice');
    expect(chatR2FileName('photo.jpg_large', 'image/jpeg')).toBe('photo.jpg_large.jpg');
    expect(chatR2FileName('rec.weba', 'audio/webm')).toBe('rec.weba.webm');
  });
});
