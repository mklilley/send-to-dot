export const DEFAULT_DOT_URL = 'https://chatgpt.com/dots';

export function getDotUrl(value = DEFAULT_DOT_URL) {
  const url = URL.parse(value);
  const error = 'Enter a Dot or conversation link from https://chatgpt.com.';
  if (!url || url.origin !== 'https://chatgpt.com' || url.username || url.password) {
    throw new Error(error);
  }

  url.pathname = url.pathname.replace(/\/+$/, '');
  if (
    url.pathname !== '/dots' &&
    !url.pathname.startsWith('/dots/') &&
    !/^\/c\/[\w-]+$/.test(url.pathname)
  ) {
    throw new Error(error);
  }
  return url.href;
}
