// The build fills this in from package.json (see vite.config.ts).
export const APP_VERSION: string = __APP_VERSION__;

export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  changes: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '0.1.0-beta.2',
    date: '2026-07-18',
    title: 'Measurement and compatibility feedback',
    changes: [
      'Added geodesic length, perimeter, and area statistics for selected line and polygon features.',
      'Added temporary distance and area measurement with live results, undo, finish, clear, and responsive controls.',
      'Details for the selected feature now show below the Places tree, and desktop no longer opens a map popup.',
      'Added compatibility feedback for every loaded file.',
    ],
  },
  {
    version: '0.1.0-beta.1',
    date: '2026-07-12',
    title: 'First public beta',
    changes: [
      'Files with up to 100,000 simple features open without freezing the page.',
      'Added virtualized Places and attribute views, point clustering, and independent document map sources.',
      'Added multi-document controls, source filenames, feature inspection, compatibility diagnostics, and large-file statistics.',
      'Reworked the toolbar, the phone layout, and the Preferences menu.',
      'Documented supported and intentionally unsupported Google Earth capabilities.',
    ],
  },
];
