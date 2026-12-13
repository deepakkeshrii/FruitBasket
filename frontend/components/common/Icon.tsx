import type { SVGProps } from 'react';

const paths: Record<string, string> = {
  search: 'M11 4a7 7 0 1 0 4.2 12.6l4.1 4.1 1.4-1.4-4.1-4.1A7 7 0 0 0 11 4Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z',
  cart: 'M3 4h2l2.4 10.2A2 2 0 0 0 9.3 16H18a2 2 0 0 0 1.9-1.4L22 8H7.2l-.6-2.6A2 2 0 0 0 4.7 4H3Zm6 14a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm8 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z',
  user: 'M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 11c4.4 0 8 2.2 8 5v2H4v-2c0-2.8 3.6-5 8-5Z',
  menu: 'M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z',
  leaf: 'M20 4c-8 0-14 3.5-15.5 10.5-.4 1.8-.3 3.4 0 4.6L3 21l1.4 1.4 2-2c1.1.4 2.6.5 4.2.1C17.5 19 20.5 12 20 4Zm-9.8 13.4 6.1-6.1-1.4-1.4-6.1 6.1c.1-4.6 3.5-8.8 9-9.9-.6 6-4.4 10.7-7.6 11.3Z',
  truck: 'M2 6h12v9h1.2a3 3 0 0 1 5.6 0H22v-4l-3-4h-3V5H2v1Zm14 3h2l2 2.7V13h-4V9ZM6 15a3 3 0 0 1 2.8 2H14v-2H2v2h1.2A3 3 0 0 1 6 15Zm0 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm12 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  shield: 'M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Zm-1 14-4-4 1.4-1.4 2.6 2.6 5.6-5.6L18 9l-7 7Z',
  cash: 'M2 6h20v12H2V6Zm2 2v8h16V8H4Zm8 1.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM5 9h2v2H5V9Zm12 4h2v2h-2v-2Z',
  mountain: 'M3 20 9.5 8l3.5 6.4L15 11l6 9H3Zm6.5-8L6.4 18h6.2l-3.1-6Z',
  box: 'M12 2 3 6.5v11L12 22l9-4.5v-11L12 2Zm0 2.2 6.4 3.2L12 10.6 5.6 7.4 12 4.2ZM5 9l6 3v7.4l-6-3V9Zm8 10.4V12l6-3v7.4l-6 3Z',
  logout: 'M10 3h9a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-9v-2h9V5h-9V3Zm1.6 5.4L13 7l5 5-5 5-1.4-1.4 2.6-2.6H3v-2h11.2l-2.6-2.6Z',
  dashboard: 'M3 3h8v10H3V3Zm10 0h8v6h-8V3ZM3 15h8v6H3v-6Zm10-4h8v10h-8V11Z',
  list: 'M4 5h2v2H4V5Zm4 0h12v2H8V5ZM4 11h2v2H4v-2Zm4 0h12v2H8v-2Zm-4 6h2v2H4v-2Zm4 0h12v2H8v-2Z',
  chart: 'M4 20V4h2v14h14v2H4Zm4-4V10h3v6H8Zm5 0V6h3v10h-3Zm5 0v-4h3v4h-3Z',
  users: 'M9 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm7 1a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM9 14c3.9 0 7 1.8 7 4v2H2v-2c0-2.2 3.1-4 7-4Zm8.5.2c2.6.4 4.5 1.8 4.5 3.3V20h-4v-2c0-1.4-.2-2.6-.5-3.8Z',
  store: 'M4 4h16l1 5a3 3 0 0 1-2 2.8V20H5v-8.2A3 3 0 0 1 3 9l1-5Zm3 9v5h4v-5H7Zm6 0v5h4v-5h-4Z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z',
  trash: 'M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Z',
  edit: 'M4 17.2V20h2.8l8.3-8.3-2.8-2.8L4 17.2ZM19.7 7.1a1 1 0 0 0 0-1.4l-1.4-1.4a1 1 0 0 0-1.4 0l-1.6 1.6 2.8 2.8 1.6-1.6Z',
  phone: 'M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.2c1.1.4 2.3.6 3.6.6a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.3.2 2.5.6 3.6a1 1 0 0 1-.3 1l-2.2 2.2Z',
  map: 'M12 2a7 7 0 0 1 7 7c0 5.2-7 13-7 13S5 14.2 5 9a7 7 0 0 1 7-7Zm0 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
  tag: 'M3 3h8l10 10-8 8L3 11V3Zm4 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z',
  back: 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20v-2Z',
  close: 'M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6 6.4 5Z',
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...rest}>
      <path d={paths[name]} />
    </svg>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M20 12c-5-4-15-2-15 8 0 9 6 15 10 14 2-.5 3-.5 5 0 4 1 10-5 10-14 0-10-10-12-10-8Z" fill="#C2362F" />
      <path d="M20 12c0-3 1-6 4-8" stroke="#5B3A1E" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M22 7c4-4 10-3 11 0-4 2-8 2-11 0Z" fill="#3B8A4E" />
    </svg>
  );
}
