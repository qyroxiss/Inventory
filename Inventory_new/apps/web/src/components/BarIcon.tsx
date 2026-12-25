// The small picture over the word on a page's buttons (Print, View, Cancel…). Only a Food & Dairy
// page on a phone shows it (food/phone.css); everywhere else the button is its word alone.

const PATHS = {
  Print: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z',
  View: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  Cancel: 'M6 6l12 12M18 6 6 18',
  Clear: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5',
  Remove: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
  New: 'M6 3h9l4 4v14H6zM12.5 10.5v6M9.5 13.5h6',
  Receive: 'M12 4v11M7.5 11 12 15.5 16.5 11M4 16v4h16v-4',
  List: 'M4 6h.01M8 6h12M4 12h.01M8 12h12M4 18h.01M8 18h12',
} as const;

export const BarIcon = ({ of }: { of: keyof typeof PATHS }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="bar-icon hidden"
  >
    <path d={PATHS[of]} />
  </svg>
);
