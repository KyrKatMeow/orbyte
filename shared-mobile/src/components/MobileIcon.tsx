import Svg, { Path } from 'react-native-svg';

const paths = {
  servers: 'M4 3h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4l-4 3v-3H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 5h10M7 12h6',
  friends: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2h14Zm-7-9a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 9v-2a4 4 0 0 0-3-4m-3-11a4 4 0 0 1 0 8',
  email: 'M3 5h18v14H3V5Zm1 1 8 7 8-7',
  map: 'm2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3V6Zm6-3v15m8-12v15',
  feed: 'M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 5h10m-10 5h6',
  you: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM5 19a7 7 0 0 1 14 0m-7-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  addFriend: 'M13 21H2v-2a4 4 0 0 1 4-4h5m-2-3a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm9 1v8m-4-4h8',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  back: 'm15 4-8 8 8 8',
  edit: 'M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7m-9 2 1-4L19 2l3 3-8 8-4 1Z',
} as const;

export function MobileIcon({ name, color, size = 22 }: { name: keyof typeof paths; color: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}><Path d={paths[name]} stroke={color} strokeWidth={name === 'more' ? 3.5 : 1.65} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}
