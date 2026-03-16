export function parseCookies(
  cookieString: string = ""
): Record<string, string> {
  return cookieString
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.length > 0)
    .reduce((acc, cookie) => {
      const [key, value] = cookie.split("=");
      if (key && value) {
        acc[key] = decodeURIComponent(value);
      }
      return acc;
    }, {} as Record<string, string>);
}

export function getCookie(
  name: string,
  cookieString?: string
): string | undefined {
  const cookies = parseCookies(
    cookieString || (typeof document !== "undefined" ? document.cookie : "")
  );
  return cookies[name];
}
