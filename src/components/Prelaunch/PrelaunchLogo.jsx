import { forwardRef } from 'react';
import symbolUrl from '../../assets/prelaunch/lunmeyo-symbol.webp';
import wordmarkUrl from '../../assets/prelaunch/lunmeyo-wordmark.webp';
import { BRAND_NAME } from '../../constants/brand';

/** The official logo picture (`public/Logo/lunmeyo.jpg`) without its background, so it lies on light and dark. */
const PrelaunchLogo = forwardRef(function PrelaunchLogo({ children }, symbolRef) {
  return (
    <div className="prelaunchLogo">
      <img
        ref={symbolRef}
        className="prelaunchLogo__symbol"
        src={symbolUrl}
        width={620}
        height={620}
        alt=""
        draggable={false}
      />
      <img
        className="prelaunchLogo__name"
        src={wordmarkUrl}
        width={764}
        height={138}
        alt={BRAND_NAME}
        draggable={false}
      />
      {children}
    </div>
  );
});

export default PrelaunchLogo;
