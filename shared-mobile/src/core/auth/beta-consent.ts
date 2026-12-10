export async function hasAcceptedBeta(_accountId: string): Promise<boolean> { return false; }
export async function acceptBeta(_accountId: string): Promise<void> { await Promise.resolve(_accountId); }
