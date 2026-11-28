import React from 'react';
import {Composition} from 'remotion';
import {Launch, TOTAL} from './Launch';
import {Lockup} from './Lockup';
import {FPS, H, W} from './theme';

export const RemotionRoot: React.FC = () => (
  <>
    {/* The launch video (1080p30, dark, cinematic) */}
    <Composition id="QuerySageLaunch" component={Launch} durationInFrames={TOTAL} fps={FPS} width={W} height={H} />
    {/* README logos (render as transparent PNG stills) */}
    <Composition id="LockupLight" component={Lockup} defaultProps={{dark: false}} durationInFrames={1} fps={FPS} width={1000} height={260} />
    <Composition id="LockupDark" component={Lockup} defaultProps={{dark: true}} durationInFrames={1} fps={FPS} width={1000} height={260} />
  </>
);
