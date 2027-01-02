import { Component, lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { FacilityDetail } from './facilities.types';
import { useInspectionSession } from './useFacilityInspections';
import { isViolationSessionCurrent } from './facilityViolations.permissions';
import './facility-context-tabs.css';

const Map = lazy(() => import('../gis-map/GisMapContainer').then(module => ({ default: module.GisMapContainer })));
class MapBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <div className="context-tab-state" role="alert"><p>Chưa thể mở bản đồ.</p>
    <button type="button" className="context-tab-button" onClick={this.props.onRetry}>Thử lại</button></div> : this.props.children; }
}
export function FacilityLocationPanel({ facility }: { facility: FacilityDetail }) {
  const owner = useInspectionSession();
  const boundary = useRef({ owner, facility, revision: 0 });
  if (boundary.current.owner !== owner || boundary.current.facility !== facility)
    boundary.current = { owner, facility, revision: boundary.current.revision + 1 };
  const allowed = isViolationSessionCurrent(owner) && owner.user?.mustChangePassword !== true
    && (['ADMIN', 'LEADER', 'INSPECTOR'].includes(owner.user?.role ?? '')
      || owner.user?.role === 'OWNER' && facility.ownerUserId === owner.user.id);
  if (!allowed) return <p className="facility-context-tab" role="status">Bạn không có quyền xem vị trí cơ sở này.</p>;
  return <LocationContent key={boundary.current.revision} facility={facility} />;
}
function LocationContent({ facility }: { facility: FacilityDetail }) {
  const id = useId(), host = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0), [tiles, setTiles] = useState<'loading' | 'ready' | 'error'>('loading');
  const valid = Number.isFinite(facility.latitude) && Number.isFinite(facility.longitude)
    && Math.abs(facility.latitude) <= 90 && Math.abs(facility.longitude) <= 180;
  useEffect(() => {
    if (!valid) return;
    const node = host.current;
    if (!node) return;
    let failed = false;
    const load = (event: Event) => {
      if (event.target instanceof HTMLImageElement && event.target.classList.contains('leaflet-tile') && !failed) setTiles('ready');
    };
    const error = (event: Event) => {
      if (event.target instanceof HTMLImageElement && event.target.classList.contains('leaflet-tile')) { failed = true; setTiles('error'); }
    };
    node.addEventListener('load', load, true); node.addEventListener('error', error, true);
    const timeout = window.setTimeout(() => { setTiles(value => value === 'loading' ? 'error' : value); }, 15000);
    return () => { node.removeEventListener('load', load, true); node.removeEventListener('error', error, true); window.clearTimeout(timeout); };
  }, [valid, attempt]);
  const retry = () => { setTiles('loading'); setAttempt(value => value + 1); };
  return <section className="facility-location facility-context-tab" aria-labelledby={id}>
    <header className="context-tab-heading"><div><h2 id={id}>Vị trí cơ sở</h2><p>{facility.address}</p></div></header>
    {!valid ? <p className="context-tab-state" role="status">Cơ sở chưa có tọa độ hợp lệ để hiển thị bản đồ.</p> : <>
      <p className="location-coordinates">Vĩ độ: {facility.latitude} · Kinh độ: {facility.longitude}</p>
      <div ref={host} className="location-map" role="region" aria-label={`Bản đồ vị trí ${facility.name}`}>
        <MapBoundary key={attempt} onRetry={retry}><Suspense fallback={<p role="status">Đang mở bản đồ…</p>}>
          <Map facilities={[facility]} center={[facility.latitude, facility.longitude]} zoom={16} clusteringEnabled={false} mapMode="markers" />
        </Suspense></MapBoundary>
      </div>
      {tiles !== 'ready' && <div className="location-map-status" role={tiles === 'error' ? 'alert' : 'status'}>
        <p>{tiles === 'error' ? 'Chưa tải được nền bản đồ. Tọa độ cơ sở vẫn được giữ nguyên.' : 'Đang tải nền bản đồ…'}</p>
        {tiles === 'error' && <button type="button" className="context-tab-button" onClick={retry}>Thử lại</button>}
      </div>}
    </>}
  </section>;
}
