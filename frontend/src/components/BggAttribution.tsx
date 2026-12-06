/**
 * Data-source credit required by the BGG XML API terms of use: every
 * public-facing page names BoardGameGeek as the source and shows the
 * official "Powered by BGG" logo, legibly, linked back to BGG.
 *
 * The logo (frontend/public/brand/powered-by-bgg.webp) has dark lettering
 * on a transparent background. Footers on dark surfaces pass `onDark`, which
 * puts the unmodified logo on a light paper badge instead of recolouring it.
 */
const BGG_URL = 'https://boardgamegeek.com';

interface BggAttributionProps {
  /** Colour/typography classes, so each footer can match its surface. */
  className?: string;
  /** Hover colour of the text link, matching the footer's other links. */
  linkHoverClassName?: string;
  /** Footer sits on a dark surface (e.g. `bg-ink`). */
  onDark?: boolean;
}

export function BggAttribution({
  className = '',
  linkHoverClassName = 'hover:text-ink',
  onDark = false,
}: BggAttributionProps) {
  const logoLinkClassName = onDark
    ? 'inline-flex items-center min-h-11 rounded-md bg-paper-hi px-1.5'
    : 'inline-flex items-center min-h-11';

  return (
    <div className={`flex flex-col sm:flex-row items-center gap-1 sm:gap-3 ${className}`}>
      <span className="whitespace-nowrap">
        Spieldaten von{' '}
        <a
          href={BGG_URL}
          target="_blank"
          rel="noreferrer"
          className={`underline decoration-dotted underline-offset-4 transition-colors ${linkHoverClassName}`}
        >
          BoardGameGeek
        </a>
      </span>
      <a href={BGG_URL} target="_blank" rel="noreferrer" className={logoLinkClassName}>
        <img
          src="/brand/powered-by-bgg.webp"
          alt="Powered by BGG"
          width={200}
          height={59}
          className="h-10 w-auto"
        />
      </a>
    </div>
  );
}
