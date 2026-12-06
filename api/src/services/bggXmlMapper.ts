/**
 * Map a parsed BGG XML API2 `thing` item onto the stored EnrichmentData
 * contract (`bgg_games.enrichment_data`).
 *
 * Differences to the legacy geekitemPreload extractor, by necessity:
 *  - alternateNames carry no `language` (the XML API has none).
 *  - shortDescription is always '' (not provided by the XML API).
 *  - description is plain text with '\n' paragraph breaks, not HTML.
 *    BGG double-escapes HTML entities in descriptions (`&amp;pound;` on
 *    the wire), so after XML decoding one HTML-entity pass remains.
 *    No frontend view renders `description`; anyone adding one must
 *    render it as text (e.g. `white-space: pre-line`), never as HTML.
 *  - slug is derived (`/<type>/<id>/<slugified primary name>`) to match
 *    the shape of the legacy `item.href`.
 */

import { decodeHTML } from 'entities';
import type { BggXmlItem } from './bggXmlApiClient';
import type { EnrichmentData } from './bggEnrichmentService';

/** Same semantics as the legacy extractor: positive integer or undefined. */
function parseStat(node: unknown): number | undefined {
  const v = node && typeof node === 'object' ? (node as { value?: unknown }).value : undefined;
  if (v === null || v === undefined || v === '') return undefined;
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Lowercase ASCII slug like BGG's URLs ("Brass: Birmingham" → "brass-birmingham"). */
export function slugifyBggName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function mapXmlItemToEnrichment(item: BggXmlItem): EnrichmentData {
  if (!item || typeof item !== 'object') {
    throw new TypeError('BGG XML item must be an object');
  }

  const names = Array.isArray(item.name) ? item.name : [];
  const primaryName = names.find((n) => n?.type === 'primary')?.value ?? '';
  const alternateNames = names
    .filter((n) => n?.type === 'alternate' && typeof n.value === 'string' && n.value !== '')
    .map((n) => ({ name: n.value as string }));

  const links = Array.isArray(item.link) ? item.link : [];
  const linkValues = (type: string): string[] =>
    links
      .filter((l) => l?.type === type && typeof l.value === 'string' && l.value !== '')
      .map((l) => l.value as string);

  const rawDescription = typeof item.description === 'string' ? item.description : '';
  const description = decodeHTML(rawDescription).trim();

  const type = typeof item.type === 'string' && item.type !== '' ? item.type : 'boardgame';
  const nameSlug = slugifyBggName(primaryName);
  const slug = `/${type}/${item.id}${nameSlug ? `/${nameSlug}` : ''}`;

  return {
    alternateNames,
    primaryName,
    description,
    shortDescription: '',
    slug,
    designers: linkValues('boardgamedesigner'),
    artists: linkValues('boardgameartist'),
    publishers: linkValues('boardgamepublisher'),
    categories: linkValues('boardgamecategory'),
    mechanics: linkValues('boardgamemechanic'),
    minPlayers: parseStat(item.minplayers),
    maxPlayers: parseStat(item.maxplayers),
    minPlaytime: parseStat(item.minplaytime),
    maxPlaytime: parseStat(item.maxplaytime),
  };
}
