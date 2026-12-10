/** Maps Orbyte's stable custom-scheme links to the startup route understood by IndexRoute. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const url = new URL(path, 'orbyte://app');
    if (url.protocol !== 'orbyte:') return path;

    const parts = url.pathname.split('/').filter(Boolean);
    const kind = url.hostname || parts[0];
    const id = url.hostname ? parts[0] : parts[1];
    const query = new URLSearchParams();
    if (kind === 'messages') query.set('tab', 'messages');
    else if (kind === 'compose') query.set('compose', '1');
    else if (kind === 'map' || kind === 'friends' || kind === 'feed' || kind === 'wrapped') query.set('tab', kind);
    else if (kind === 'dm' && id) query.set('open_dm', id);
    else if (kind === 'channel' && id) query.set('channel_id', id);
    else if (kind === 'post' && id) query.set('open_post', id);
    else return path;

    return `/?${query.toString()}`;
  } catch {
    // A malformed incoming link must never crash app startup.
    return path;
  }
}
