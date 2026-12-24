export const BackButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="block entrance-back" onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M11 4 3 12l8 8 2-2-4.500-4.500H21v-3H8.500L13 6Z" fill="currentColor" />
    </svg>
    Back
  </button>
);
