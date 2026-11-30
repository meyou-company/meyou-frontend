import { useGlobalLoader } from "../../context/GlobalLoaderContext";
import {
  COMET_FALLBACK_SRC,
  COMET_RESPONSIVE_SIZES,
  COMET_WEBP_SRCSET,
} from "../../constants/brandLogoAssets";
import "./GlobalLoader.scss";

export default function GlobalLoader() {
    const { isLoading } = useGlobalLoader();

     if (!isLoading) return null;

    return ( 
  <div className="global-loader">
    <div className="orbit">

    <img
      src="/earth.png"
      alt=""
      className="earth"
      aria-hidden="true"
    />

    <div className="cometOrbit">
      <picture>
        <source type="image/webp" srcSet={COMET_WEBP_SRCSET} sizes={COMET_RESPONSIVE_SIZES} />
        <img
          src={COMET_FALLBACK_SRC}
          alt=""
          className="comet"
          aria-hidden="true"
        />
      </picture>
    </div>

  </div>
</div>
    );
}