import { useEffect } from 'react';
import { GLOBAL_COUNTRY, type CountryNode } from './lib/globeData';

/** Y2K-styled details panel opened by clicking a globe node. */
export function CountryPopover({ node, onClose }: { node: CountryNode; onClose(): void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onScroll = () => {
      if (window.scrollY > window.innerHeight * 0.6) onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
    };
  }, [onClose]);

  const recent = [...node.competitions].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <aside className="country-pop" role="dialog" aria-label={`${node.name} competition details`} aria-live="polite">
      <button className="cp-close" onClick={onClose} aria-label="Close country details">×</button>
      <p className="cp-kicker">
        NODE // {node.code === GLOBAL_COUNTRY ? 'WEB' : node.code}
        <span>LAT {node.lat.toFixed(1)} · LON {node.lon.toFixed(1)}</span>
      </p>
      <h3>{node.name}</h3>
      <p className="cp-count"><b>{node.count}</b> competition{node.count === 1 ? '' : 's'}</p>
      <ul className="cp-list">
        {recent.slice(0, 3).map((c, i) => (
          <li key={`${c.title}-${i}`}><span>{c.title}</span><small>{c.date}</small></li>
        ))}
      </ul>
      {recent.length > 3 && <p className="cp-more">+{recent.length - 3} more in this node</p>}
    </aside>
  );
}
