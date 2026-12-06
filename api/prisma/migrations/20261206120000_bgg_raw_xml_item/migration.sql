-- Store the parsed BGG XML API2 `thing` <item> alongside the structured
-- enrichmentData projection, so re-extraction keeps working without
-- network. Additive and nullable: existing rows (incl. their legacy
-- raw_preload blobs) are untouched.
ALTER TABLE "bgg_games" ADD COLUMN IF NOT EXISTS "raw_xml_item" JSONB;
