export const APP_VERSION = '0.1.0-beta.2';

export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  changes: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: APP_VERSION,
    date: '2026-07-18',
    title: 'Measurement and compatibility feedback',
    changes: [
      'Added geodesic length, perimeter, and area statistics for selected line and polygon features.',
      'Added temporary distance and area measurement with live results, undo, finish, clear, and responsive controls.',
      'Unified selected-feature details below the Places tree and removed redundant desktop map popups.',
      'Added compatibility feedback for every loaded file and expanded the privacy-safe, redacted corpus workflow.',
    ],
  },
  {
    version: '0.1.0-beta.1',
    date: '2026-07-12',
    title: 'First public beta',
    changes: [
      'Added a worker-based streaming KML/KMZ pipeline designed for 100,000 mostly simple features.',
      'Added virtualized Places and attribute views, point clustering, and independent document map sources.',
      'Added multi-document controls, source filenames, feature inspection, compatibility diagnostics, and large-file statistics.',
      'Improved the responsive toolbar, mobile drawer, Preferences menu, and desktop/mobile browser coverage.',
      'Documented supported and intentionally unsupported Google Earth capabilities.',
    ],
  },
];
