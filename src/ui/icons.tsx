const paths = {
  back: 'M19 12H5M11 6l-6 6 6 6', down: 'M6 9l6 6 6-6', close: 'M6 6l12 12M18 6L6 18',
  pen: 'M4 20h4L19 9l-4-4L4 16v4z', heart: 'M12 20s-8-5-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 9c0 6-8 11-8 11z',
  shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3',
  repeat: 'M4 11V9a3 3 0 013-3h12M16 3l3 3-3 3M20 13v2a3 3 0 01-3 3H5M8 15l-3 3 3 3',
  list: 'M4 7h13M4 12h13M4 17h9', search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14', check: 'M5 13l4 4L19 7',
  note: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z',
  settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 4v6M10 14v6', more: 'M12 5v.01M12 12v.01M12 19v.01',
  drag: 'M5 9h14M5 15h14', sort: 'M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3',
  play: 'M8 5l12 7-12 7z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  next: 'M16 5h3v14h-3zM4 5l11 7-11 7z', previous: 'M5 5h3v14H5zM20 5v14L9 12z',
};
export type IconName = keyof typeof paths;
const solid: IconName[] = ['play', 'pause', 'next', 'previous'];

export function Icon({ name, size = 24, filled }: { name: IconName; size?: number; filled?: boolean }) {
  const fill = filled ?? solid.includes(name);
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0"
      fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'}
      strokeWidth={name === 'more' ? 3 : 2} strokeLinecap="round" strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
