import { API_ORIGIN } from './api.js';

export const conversationPath = conversation => `/api/${conversation.kind === 'dm' ? 'dms' : 'channels'}/${encodeURIComponent(conversation.id)}/messages`;
export const messagePath = (conversation, messageID) => `/api/${conversation.kind === 'dm' ? 'dm-messages' : 'messages'}/${encodeURIComponent(messageID)}`;

export function messagePayload(content, files, replyID) {
  if (!content.trim() && !files.length) throw new Error('Write a message or attach a file.');
  if (files.length > 4) throw new Error('You can attach up to four files.');
  if (files.length) {
    const body = new FormData();
    body.append('content', content);
    if (replyID) body.append('reply_to_id', replyID);
    for (const file of files) body.append('files', file, file.name);
    return body;
  }
  return { content, ...(replyID ? { reply_to_id: replyID } : {}) };
}

export function mergeMessages(older, current) {
  const seen = new Set(current.map(message => message.id));
  return [...older.filter(message => !seen.has(message.id)), ...current];
}

// Only send the session token to Orbyte's own media origin.
export function protectedMediaURL(value) {
  const url = new URL(String(value || ''), API_ORIGIN);
  if (url.origin !== API_ORIGIN || !url.pathname.startsWith('/media/')) throw new Error('This attachment address is not supported.');
  return url.href;
}
