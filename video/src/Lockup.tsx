/* Logo + wordmark on a transparent background, for the GitHub README (light and dark variants). */
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {Mark} from './components';
import {sans} from './theme';

export const Lockup: React.FC<{dark: boolean}> = ({dark}) => (
  <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', background: 'transparent'}}>
    <div style={{display: 'flex', alignItems: 'center', gap: 34}}>
      <Mark size={150} style={{filter: dark ? 'none' : 'drop-shadow(0 10px 18px rgba(29,107,86,0.25))'}} />
      <span style={{fontFamily: sans, fontSize: 132, letterSpacing: '-0.03em', lineHeight: 1}}>
        <span style={{fontWeight: 600, color: dark ? '#f2f2f4' : '#0f1412'}}>Query</span>
        <span style={{fontWeight: 500, color: dark ? '#9fd394' : '#1d6b56'}}>Sage</span>
      </span>
    </div>
  </AbsoluteFill>
);
