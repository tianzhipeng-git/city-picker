import { Composition } from 'remotion';
import { QijuPromo } from './QijuPromo';
import { TOTAL_FRAMES, FPS } from './timeline';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="QijuPromo"
        component={QijuPromo}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={1920}
        height={1080}
        defaultProps={{ bgm: true }}
      />
    </>
  );
};
