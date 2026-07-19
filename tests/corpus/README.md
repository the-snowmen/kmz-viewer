# Compatibility corpus

These fixtures represent common KML/KMZ producers and confirmed compatibility edge cases. They contain no production coordinates, private attributes, or original customer files.

When real-world feedback reveals a reproducible difference:

1. Reduce it to the smallest synthetic or explicitly redacted KML that preserves the behavior.
2. Remove private names, coordinates, descriptions, and attributes.
3. Add the fixture here and assert equivalent synchronous/streaming behavior in `compatibilityCorpus.test.ts`.
4. Assert the corrected behavior or an explicit compatibility warning so the issue cannot silently return.
