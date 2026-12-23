export function ownerKey(identity: { sub: string; stage: string }): string {
  return `${identity.sub}:${identity.stage}`;
}
