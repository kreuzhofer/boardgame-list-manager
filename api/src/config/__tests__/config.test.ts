import { config } from '../index';

describe('config.bggImages', () => {
  it('holds only the thumbnail switch and cache dir (no scraper or crawler settings)', () => {
    expect(Object.keys(config.bggImages).sort()).toEqual(['cacheDir', 'scrapeEnabled']);
  });
});
