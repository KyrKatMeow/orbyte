export const channelKind = channel => String(channel?.channel_kind || channel?.type || 'text').toLowerCase();

export function calendarEventBody({ title, description, starts_at, ends_at }) {
  const start = Date.parse(starts_at);
  const end = ends_at ? Date.parse(ends_at) : null;
  if (String(title || '').trim().length < 2) throw new Error('Event title must be at least 2 characters.');
  if (!Number.isFinite(start)) throw new Error('Choose a valid event date.');
  if (end !== null && (!Number.isFinite(end) || end < start)) throw new Error('The event end must be after its start.');
  return { title: String(title).trim(), description: String(description || '').trim(), starts_at: start, ends_at: end };
}

export function eventDate(value) {
  const number=Number(value);
  return new Date(number < 100_000_000_000 ? number * 1000 : number);
}
