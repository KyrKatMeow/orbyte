import React, { useState } from 'react';
import { Image, ImageProps } from 'react-native';
import { API_BASE_URL, resolveMediaURL } from '../core/api/client';
import { useApp } from '../core/state/app-context';

/** Loads public CDN images and authenticated Orbyte media using the same session as API calls. */
export function OrbyteImage({ uri, onError, ...props }: Omit<ImageProps, 'source'> & { uri?: string | null }) {
  const { token } = useApp();
  const [failedURI, setFailedURI] = useState<string | null>(null);
  const resolved = resolveMediaURL(uri);
  // Keep the last failed URL as the state. A different URL automatically retries
  // without an effect-driven extra render every time a list row changes identity.
  if (!resolved || failedURI === resolved) return null;
  let headers: Record<string, string> | undefined;
  try {
    const imageHost = new URL(resolved);
    const apiHost = new URL(API_BASE_URL);
    // The iOS client authenticates every request sent to the API origin, including
    // legacy `/uploads`, `/avatars`, and `/media` paths that are not under `/api`.
    if (token && imageHost.host === apiHost.host) {
      headers = { Authorization: `Bearer ${token}` };
    }
  } catch { return null; }
  return <Image {...props} source={{ uri: resolved, ...(headers ? { headers } : {}) }} onError={(event) => { setFailedURI(resolved); onError?.(event); }} />;
}
