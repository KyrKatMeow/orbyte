export function safeImageURL(value) {
  const raw=String(value||'').trim();
  if(!raw)return '';
  if(raw.startsWith('/media/'))return `https://api.orbyte.fun${raw}`;
  if(raw.startsWith('/assets/'))return `https://orbyte.fun${raw}`;
  try {const url=new URL(raw);return url.protocol==='https:'?url.href:'';}
  catch {return '';}
}
