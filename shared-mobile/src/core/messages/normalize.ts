import type { Message, User } from '../state/app-context';

/** The API returns flat author fields, while optimistic messages carry a nested user. */
export function normalizeMessage(message: Message, viewerID?: string | null): Message {
  const author: User | undefined = message.user || (message.user_id ? {
    id: message.user_id,
    username: message.username || message.display_name || 'member',
    display_name: message.display_name || message.username || 'Member',
    avatar_url: message.avatar_url || null,
  } : undefined);
  return {
    ...message,
    user: author,
    attachments: message.attachments?.map(file => ({ ...file, name: file.name || file.file_name, size: file.size ?? file.file_size })),
    reactions: message.reactions?.map(reaction => ({ ...reaction, me: reaction.me ?? Boolean(viewerID && reaction.user_ids?.includes(viewerID)) })),
  };
}
