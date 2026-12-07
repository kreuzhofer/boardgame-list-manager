/** Hides login tokens in a URL before it is written to the log. */
export function redactUrl(url: string): string {
  return url.replace(/([?&]token=)[^&]*/g, '$1***');
}
