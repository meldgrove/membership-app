/** The app's icon: a circle of people around one middle, on the tile of the engagement apps. Both colors are fixed. */
export function AppTile() {
  return (
    <svg data-app-tile="" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" aria-hidden="true">
      <path
        fill="#CD4B0C"
        d="M9.3 0H28.5A3.5 3.5 0 0 1 32 3.5V22.7A9.3 9.3 0 0 1 22.7 32H3.5A3.5 3.5 0 0 1 0 28.5V9.3A9.3 9.3 0 0 1 9.3 0Z"
      />
      <g fill="#FFFFFF">
        <circle cx="16" cy="16" r="3.6" />
        <circle cx="16" cy="7.6" r="2.3" />
        <circle cx="24" cy="13.4" r="2.3" />
        <circle cx="20.9" cy="22.8" r="2.3" />
        <circle cx="11.1" cy="22.8" r="2.3" />
        <circle cx="8" cy="13.4" r="2.3" />
      </g>
    </svg>
  );
}
