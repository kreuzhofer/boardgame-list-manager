import { redactUrl } from '../redactUrl';

describe('redactUrl', () => {
  it.each([
    ['/api/sse?token=abc.def-ghi', '/api/sse?token=***'],
    ['/api/sse/admin?x=1&token=abc&y=2', '/api/sse/admin?x=1&token=***&y=2'],
    ['/api/games?q=token', '/api/games?q=token'],
  ])('turns %s into %s', (url, logged) => {
    expect(redactUrl(url)).toBe(logged);
  });
});
