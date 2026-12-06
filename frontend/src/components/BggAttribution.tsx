/**
 * Data-source credit required by the BGG XML API terms of use:
 * every public-facing page must name BoardGameGeek as the source and
 * link back to it. The official "Powered by BGG" logo belongs inside
 * the link once its asset is in frontend/public/brand/.
 */
interface BggAttributionProps {
  /** Colour/typography classes, so each footer can match its surface. */
  className?: string;
  /** Hover colour of the link, matching the footer's other links. */
  linkHoverClassName?: string;
}

export function BggAttribution({
  className = '',
  linkHoverClassName = 'hover:text-ink',
}: BggAttributionProps) {
  return (
    <p className={className}>
      Spieldaten von{' '}
      <a
        href="https://boardgamegeek.com"
        target="_blank"
        rel="noreferrer"
        className={`underline decoration-dotted underline-offset-4 transition-colors ${linkHoverClassName}`}
      >
        BoardGameGeek
      </a>
    </p>
  );
}
