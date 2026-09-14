export const APP_SCHEME = 'com.village.app';
export const PUBLIC_SITE_URL =
  (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/+$/, '') ||
  'https://varadayapalli.vercel.app';

export const buildPublicPostShareUrl = (postId: string) =>
  `${PUBLIC_SITE_URL}/share/post/${encodeURIComponent(postId)}`;

export const buildPublicAppDownloadUrl = () =>
  `${PUBLIC_SITE_URL}/download`;

export const buildAppPostShareUrl = (postId: string) =>
  `${APP_SCHEME}://share/post/${encodeURIComponent(postId)}`;

const getUrlPath = (value: URL) => {
  if (value.protocol === `${APP_SCHEME}:`) {
    return `/${value.host}${value.pathname}`.replace(/\/+/g, '/');
  }

  return value.pathname;
};

export const resolveSharedPostRoute = (rawUrl: string) => {
  try {
    const parsed = new URL(rawUrl);
    const path = getUrlPath(parsed);
    const match = path.match(/^\/share\/post\/([^/?#]+)/i);
    if (match) {
      return `/feed?post=${encodeURIComponent(decodeURIComponent(match[1]))}`;
    }

    if (path === '/feed') {
      const postId = parsed.searchParams.get('post');
      if (postId) {
        return `/feed?post=${encodeURIComponent(postId)}`;
      }
    }
  } catch {
    return null;
  }

  return null;
};
