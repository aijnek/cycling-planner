import React from 'react';
import {Composition, continueRender, delayRender, staticFile} from 'remotion';
// アプリと landing page と同じ Noto Sans JP にする
import '@fontsource/noto-sans-jp/400.css';
import '@fontsource/noto-sans-jp/700.css';
import {Movie} from './Movie';
import {FONT, TEXTS} from './ui';

const h = delayRender('fonts');
Promise.all([400, 700].map((w) => document.fonts.load(`${w} 40px ${FONT}`, TEXTS))).then(() => continueRender(h));

export const Root: React.FC = () => <Composition id="movie" component={Movie} width={1920} height={1080} fps={60} durationInFrames={3600} />;
