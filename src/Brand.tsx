import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LOGO_SRC } from './lib/assets';
import { cropTransparent, loadImage, removeBlackBackground } from './lib/imageMask';

/**
 * Navbar brand: CompeTrack logo mark + wordmark, horizontally aligned.
 * The supplied PNG is an opaque square on a near-black backdrop, so it is
 * masked and cropped in the browser (same technique as the 3D stickers).
 * If the binary logo is missing, only the wordmark is shown.
 */
export function Brand() {
  const [failed, setFailed] = useState(false);
  const [src, setSrc] = useState(LOGO_SRC);

  useEffect(() => {
    let alive = true;
    loadImage(LOGO_SRC)
      .then((img) => {
        const canvas = cropTransparent(removeBlackBackground(img, 512));
        try {
          const data = canvas.toDataURL('image/png');
          if (alive) setSrc(data);
        } catch {
          /* Cross-origin asset without CORS: keep the original image. */
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <Link className="brand" to="/" aria-label="CompeTrack home">
      {!failed && (
        <img className="brand-logo" src={src} alt="" aria-hidden="true" onError={() => setFailed(true)} />
      )}
      <span className="brand-name">CompeTrack</span>
    </Link>
  );
}
