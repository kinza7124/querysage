import {loadFont as loadSans} from '@remotion/google-fonts/IBMPlexSans';
import {loadFont as loadMono} from '@remotion/google-fonts/IBMPlexMono';
import {Easing} from 'remotion';

export const sans = loadSans('normal', {weights: ['400', '500', '600', '700'], subsets: ['latin']}).fontFamily;
export const mono = loadMono('normal', {weights: ['400', '500', '600'], subsets: ['latin']}).fontFamily;

/** QuerySage brand, light appearance (matches app/frontend/src/index.css light mode). */
export const C = {
  bg: '#f5f6f3',
  pane: '#ffffff',
  pane2: '#f7f8f6',
  sunken: '#f2f4f1',
  line: 'rgba(15,20,18,0.07)',
  line2: 'rgba(15,20,18,0.11)',
  fill: 'rgba(15,20,18,0.08)',
  fill2: 'rgba(15,20,18,0.045)',
  text: '#0f1412',
  text2: '#525c57',
  text3: '#8b938f',
  accent: '#1d6b56',
  accentFill: '#1f7a62',
  accentSoft: 'rgba(29,107,86,0.09)',
  sage: '#2f6152',
  sageDeep: '#1c3d33',
  leaf: '#b8e0ab',
  brandText: '#1d6b56',
  red: '#d6342f',
  redSoft: 'rgba(229,72,77,0.075)',
  green: '#1e9150',
  greenSoft: 'rgba(34,150,79,0.09)',
  teal: '#0b7f95',
  tealSoft: 'rgba(11,127,149,0.08)',
  pink: '#c8164b',
  pinkSoft: 'rgba(255,45,85,0.08)',
  // Xcode-light syntax colors, same as the app
  kw: '#ad3da4',
  str: '#c41a16',
  num: '#1c00cf',
  fn: '#3e8087',
  op: '#6c7570',
  // elevation: layered, soft, slightly green-tinted
  shadow: '0 1px 2px rgba(15,20,18,0.06), 0 12px 32px -8px rgba(15,20,18,0.10), 0 40px 100px -30px rgba(29,107,86,0.22)',
  shadowSm: '0 1px 2px rgba(15,20,18,0.05), 0 8px 24px -10px rgba(15,20,18,0.12)',
};

export const FPS = 30;
export const W = 1920;
export const H = 1080;

/** Apple-style ease: fast start, long soft landing. */
export const easeOut = Easing.bezier(0.32, 0.72, 0, 1);
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);
