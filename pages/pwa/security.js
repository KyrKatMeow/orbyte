import { request, session } from './api.js';

export function decodeBase64URL(value) {
  const raw=String(value).replace(/-/g,'+').replace(/_/g,'/');
  const bytes=atob(raw+'='.repeat((4-raw.length%4)%4));
  return Uint8Array.from(bytes, c=>c.charCodeAt(0));
}
export function encodeBase64URL(value) {
  if (value == null) return null;
  const bytes=new Uint8Array(value); let binary='';
  for (const byte of bytes) binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function credentialJSON(credential) {
  if (!credential) throw new Error('No passkey was returned.');
  if (typeof credential.toJSON==='function') return credential.toJSON();
  const source=credential.response, response={clientDataJSON:encodeBase64URL(source.clientDataJSON)};
  for (const key of ['attestationObject','authenticatorData','signature','userHandle']) if (source[key]!=null) response[key]=encodeBase64URL(source[key]);
  if (typeof source.getTransports==='function') response.transports=source.getTransports();
  return {id:credential.id,rawId:encodeBase64URL(credential.rawId),type:credential.type,response,clientExtensionResults:credential.getClientExtensionResults?.()||{}};
}
export function credentialOptions(options, registration) {
  const converted={...options,challenge:decodeBase64URL(options.challenge)};
  if (registration) {
    converted.user={...options.user,id:decodeBase64URL(options.user.id)};
    if(options.excludeCredentials) converted.excludeCredentials=options.excludeCredentials.map(item=>({...item,id:decodeBase64URL(item.id)}));
  } else if(options.allowCredentials) converted.allowCredentials=options.allowCredentials.map(item=>({...item,id:decodeBase64URL(item.id)}));
  return converted;
}
function credentials() {
  if (!globalThis.PublicKeyCredential || !navigator.credentials) throw new Error('Passkeys are unavailable in this browser.');
  return navigator.credentials;
}
export async function registerPasskey(password, name) {
  const provider=credentials();
  const start=await request('/api/account/passkeys/register/options',{method:'POST',body:{password}});
  const credential=await provider.create({publicKey:credentialOptions(start.options,true)});
  return request('/api/account/passkeys/register/verify',{method:'POST',body:{challenge_id:start.challenge_id,response:credentialJSON(credential),name}});
}
export async function useLoginPasskey(challengeID) {
  const provider=credentials();
  const start=await request('/api/auth/2fa/passkey/options',{method:'POST',body:{challenge_id:challengeID}});
  const credential=await provider.get({publicKey:credentialOptions(start.options,false)});
  return request('/api/auth/2fa/passkey/verify',{method:'POST',body:{challenge_id:start.challenge_id,response:credentialJSON(credential),device_id:session.device}});
}
