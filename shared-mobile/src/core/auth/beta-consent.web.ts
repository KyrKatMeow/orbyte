const keyFor = (accountId: string) => `orbyte.beta.accepted.${accountId}`;

export async function hasAcceptedBeta(accountId: string): Promise<boolean> {
  return typeof window !== 'undefined' && window.localStorage.getItem(keyFor(accountId)) === '1';
}

export async function acceptBeta(accountId: string): Promise<void> {
  if (typeof window !== 'undefined') window.localStorage.setItem(keyFor(accountId), '1');
}
