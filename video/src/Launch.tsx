import React from 'react';
import {AbsoluteFill, Audio, interpolate, staticFile, useVideoConfig} from 'remotion';
import {linearTiming, springTiming, TransitionSeries} from '@remotion/transitions';
import {fade} from '@remotion/transitions/fade';
import {slide} from '@remotion/transitions/slide';
import {BeforeAfter, BEFORE_AFTER_FRAMES, PasteMode} from './scenes/Compare';
import {Demo} from './scenes/Demo';
import {Captions} from './Captions';
import {ErrorWall, Hook, HowItWorks, LogoReveal} from './scenes/Intro';
import {Laptop, OutroCard, PerType, Results} from './scenes/Outro';
import {C} from './theme';

export const SCENES = [
  {id: 'hook', dur: 150, el: <Hook />},
  {id: 'errors', dur: 150, el: <ErrorWall />},
  {id: 'logo', dur: 150, el: <LogoReveal />},
  {id: 'how', dur: 240, el: <HowItWorks />},
  {id: 'demo', dur: 600, el: <Demo />},
  {id: 'paste', dur: 270, el: <PasteMode />},
  {id: 'compare', dur: BEFORE_AFTER_FRAMES, el: <BeforeAfter />},
  {id: 'results', dur: 330, el: <Results />},
  {id: 'types', dur: 180, el: <PerType />},
  {id: 'laptop', dur: 240, el: <Laptop />},
  {id: 'outro', dur: 210, el: <OutroCard />},
];
export const T_DUR = 16;
const SLIDE_DUR = 24; // the slide into the product demo
export const TOTAL = SCENES.reduce((s, x) => s + x.dur, 0) - T_DUR * (SCENES.length - 2) - SLIDE_DUR;

export const Launch: React.FC = () => {
  const {durationInFrames} = useVideoConfig();
  return (
    <AbsoluteFill style={{backgroundColor: C.bg}}>
      <TransitionSeries>
        {SCENES.map((s, i) => (
          <React.Fragment key={s.id}>
            <TransitionSeries.Sequence durationInFrames={s.dur}>{s.el}</TransitionSeries.Sequence>
            {i < SCENES.length - 1 &&
              (s.id === 'how' ? (
                <TransitionSeries.Transition presentation={slide({direction: 'from-bottom'})} timing={springTiming({config: {damping: 200}, durationInFrames: SLIDE_DUR})} />
              ) : (
                <TransitionSeries.Transition presentation={fade()} timing={linearTiming({durationInFrames: T_DUR})} />
              ))}
          </React.Fragment>
        ))}
      </TransitionSeries>
      <Captions />
      <Audio src={staticFile('voiceover.wav')} />
      <Audio
        src={staticFile('music.wav')}
        volume={(f) => interpolate(f, [0, 30, durationInFrames - 60, durationInFrames], [0, 0.35, 0.35, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}
      />
    </AbsoluteFill>
  );
};
