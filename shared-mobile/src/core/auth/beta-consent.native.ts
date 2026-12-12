import * as SecureStore from 'expo-secure-store';

const keyFor = (accountId: string) => `orbyte.beta.accepted.${accountId}`;

export async function hasAcceptedBeta(accountId: string): Promise<boolean> {
  return (await SecureStore.getItemAsync(keyFor(accountId))) === '1';
}

export async function acceptBeta(accountId: string): Promise<void> {
  await SecureStore.setItemAsync(keyFor(accountId), '1');
}
