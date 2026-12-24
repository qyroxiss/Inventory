/** A line icon (24×24, stroked) from its path: menus, section cards, Recent Transactions. */
export const Icon = ({
  d,
  size = 18,
  width = 1.7,
}: {
  d: string;
  size?: number;
  width?: number;
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="flex-none"
  >
    <path d={d} />
  </svg>
);
