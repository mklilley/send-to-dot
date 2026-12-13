export function getDotUrl(value) {
  const url = typeof value === 'string' ? URL.parse(value.trim()) : null;
  const error = 'Enter the full address of an open Dot or ChatGPT conversation.';
  if (!url || url.origin !== 'https://chatgpt.com' || url.username || url.password) {
    throw new Error(error);
  }

  url.pathname = url.pathname.replace(/\/+$/, '');
  if (!url.pathname.startsWith('/dots/') && !/^\/c\/[\w-]+$/.test(url.pathname)) {
    throw new Error(error);
  }
  return url.href;
}
