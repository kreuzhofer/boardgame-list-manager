/**
 * Unit tests for mapping a parsed BGG XML API2 `thing` item onto the
 * stored EnrichmentData contract.
 */

import * as fs from 'fs';
import * as path from 'path';
import { parseThingResponse, BggXmlItem } from '../bggXmlApiClient';
import { mapXmlItemToEnrichment, slugifyBggName } from '../bggXmlMapper';

const items = parseThingResponse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'bgg-thing-224517-13.xml'), 'utf8'),
);
const brass = items.get(224517)!;
const catan = items.get(13)!;

describe('mapXmlItemToEnrichment', () => {
  describe('against the real BGG fixture', () => {
    const e = mapXmlItemToEnrichment(brass);

    it('maps the primary name', () => {
      expect(e.primaryName).toBe('Brass: Birmingham');
    });

    it('maps alternate names as { name } without language', () => {
      expect(e.alternateNames).toContainEqual({ name: 'ブラス：バーミンガム' });
      expect(e.alternateNames).toHaveLength(6);
      for (const alt of e.alternateNames) {
        expect(Object.keys(alt)).toEqual(['name']);
      }
      expect(e.alternateNames.map((a) => a.name)).not.toContain('Brass: Birmingham');
    });

    it('includes German alternate titles', () => {
      const c = mapXmlItemToEnrichment(catan);
      expect(c.primaryName).toBe('Catan');
      expect(c.alternateNames.map((a) => a.name)).toContain('Die Siedler von Catan');
    });

    it('maps link lists by type, in BGG order', () => {
      expect(e.designers).toEqual(['Gavan Brown', 'Matt Tolman', 'Martin Wallace']);
      expect(e.artists).toContain('Lina Cossette');
      expect(e.artists).toHaveLength(7);
      expect(e.publishers).toEqual(['Roxley', 'Arclight Games', 'Board Game Rookie']);
      expect(e.categories).toEqual(expect.arrayContaining(['Economic', 'Industry / Manufacturing']));
      expect(e.mechanics).toEqual(expect.arrayContaining(['Hand Management', 'Network and Route Building']));
    });

    it('does not leak other link types (expansions, families) into the lists', () => {
      const c = mapXmlItemToEnrichment(catan);
      expect(c.publishers).not.toContain('Die Siedler von Catan: Cheops');
      expect(c.designers).toEqual(['Klaus Teuber']);
    });

    it('parses player counts and play times as numbers', () => {
      expect(e.minPlayers).toBe(2);
      expect(e.maxPlayers).toBe(4);
      expect(e.minPlaytime).toBe(60);
      expect(e.maxPlaytime).toBe(120);
    });

    it('keeps the description as plain text with paragraph newlines and decoded HTML entities', () => {
      expect(e.description.startsWith('Brass: Birmingham is an economic strategy game')).toBe(true);
      expect(e.description).toContain('1870.\n\nIt offers');
      // BGG double-escapes: &amp;pound; on the wire → £
      expect(e.description).toContain('Take a £30 loan');
      expect(e.description).not.toMatch(/&[a-z#0-9]+;/i);
      expect(e.description).toBe(e.description.trim());
    });

    it('has no short description in the XML API', () => {
      expect(e.shortDescription).toBe('');
    });

    it('derives a BGG-style slug from type, id and primary name', () => {
      expect(e.slug).toBe('/boardgame/224517/brass-birmingham');
      expect(mapXmlItemToEnrichment(catan).slug).toBe('/boardgame/13/catan');
    });
  });

  describe('missing / odd fields', () => {
    const minimal: BggXmlItem = { id: '42', type: 'boardgameexpansion' };

    it('returns empty values for a minimal item, like the legacy extractor', () => {
      expect(mapXmlItemToEnrichment(minimal)).toEqual({
        alternateNames: [],
        primaryName: '',
        description: '',
        shortDescription: '',
        slug: '/boardgameexpansion/42',
        designers: [],
        artists: [],
        publishers: [],
        categories: [],
        mechanics: [],
        minPlayers: undefined,
        maxPlayers: undefined,
        minPlaytime: undefined,
        maxPlaytime: undefined,
      });
    });

    it.each([
      ['0', undefined],
      ['', undefined],
      ['abc', undefined],
      ['-3', undefined],
      ['6', 6],
    ])('numeric value "%s" → %p', (raw, expected) => {
      const e = mapXmlItemToEnrichment({ ...minimal, minplayers: { value: raw } });
      expect(e.minPlayers).toBe(expected);
    });

    it('does not interpret HTML in the description (plain text stays plain)', () => {
      const e = mapXmlItemToEnrichment({ ...minimal, description: 'a &lt;b&gt; tag' });
      expect(e.description).toBe('a <b> tag');
    });

    it('throws on a non-object item', () => {
      expect(() => mapXmlItemToEnrichment(null as unknown as BggXmlItem)).toThrow(TypeError);
    });
  });
});

describe('slugifyBggName', () => {
  it.each([
    ['Brass: Birmingham', 'brass-birmingham'],
    ['Die Siedler von Catan', 'die-siedler-von-catan'],
    ['Ticket to Ride: Europe', 'ticket-to-ride-europe'],
    ['Café International', 'cafe-international'],
    ['  7 Wonders!! ', '7-wonders'],
    ['ブラス', ''],
  ])('%s → %s', (name, slug) => {
    expect(slugifyBggName(name)).toBe(slug);
  });
});
