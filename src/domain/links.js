// Task links are typed by people and end up in <a href>. HTML-escaping does not stop
// `javascript:` or `data:` URLs, so only http(s) links are ever rendered as links.

/** Returns a safe absolute http(s) URL, or '' if the text is not one. A bare "drive.google.com/x" gets https://. */
export function safeUrl(input) {
  const raw = String(input ?? '').trim();
  if (!raw || /[\u0000-\u001f\u007f]/.test(raw)) return '';
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^/?#]*:\d+(?:[/?#]|$)/.test(raw); // "host:8080/x" is not a scheme
  try {
    const url = new URL(hasScheme ? raw : `https://${raw}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}
