import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  ArrowRight,
  Compass,
  Images,
  Layers,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildCraftMapPoints,
  CRAFT_CATEGORY_STYLES,
  MAYURBHANJ_DISTRICT_GEOJSON,
  ODISHA_STATE_GEOJSON,
  type CraftMapCategory,
  type CraftMapPoint,
  type MapRegionScope,
} from '../data/craftMapLocations';
import type { ArtisanProfile, CraftHeritage } from '../types';
import { SafeImage } from './SafeImage';

interface OdishaCraftMapProps {
  crafts: CraftHeritage[];
  artisans?: ArtisanProfile[];
  activeCraftId?: string;
  onSelectCraft?: (craft: CraftHeritage) => void;
}

type TileLayerMode = 'osm' | 'topo';

const TILE_CONFIGS: Record<
  TileLayerMode,
  {
    label: string;
    url: string;
    attribution: string;
    maxZoom: number;
    subdomains?: string | string[];
  }
> = {
  osm: {
    label: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    maxZoom: 18,
  },
  topo: {
    label: 'Terrain & Rivers',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      'Map data: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors, SRTM | Style: &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a>',
    maxZoom: 17,
    subdomains: 'abc',
  },
};

const GLYPH_SVG: Record<string, string> = {
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  diamond: '<path d="M12 2 20 12 12 22 4 12Z"/><circle cx="12" cy="12" r="2.2"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M2 12h3M19 12h3M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12"/>',
};

function createCraftMarkerIcon(point: CraftMapPoint, isSelected: boolean): L.DivIcon {
  const style = CRAFT_CATEGORY_STYLES[point.artCategory] || CRAFT_CATEGORY_STYLES['Tribal Art'];
  const size = isSelected ? 40 : 32;
  const isWider = point.regionScope === 'wider-odisha';
  const ringBorder = isSelected
    ? '3px solid #C8A253'
    : isWider
      ? '2.5px dashed #FFFFFF'
      : '2.5px solid #FFFFFF';
  const shadow = isSelected
    ? '0 0 0 5px rgba(200, 162, 83, 0.28), 0 8px 18px rgba(28, 36, 32, 0.34)'
    : '0 4px 12px rgba(28, 36, 32, 0.28)';
  const glyphMarkup = GLYPH_SVG[style.glyph] || GLYPH_SVG.diamond;
  const iconDim = isSelected ? 17 : 14;

  // Static SVG icon built strictly from internal trusted constants (no user/external text interpolated)
  const html = `
    <div style="
      width:${size}px;
      height:${size}px;
      border-radius:9999px;
      background:${style.color};
      border:${ringBorder};
      box-shadow:${shadow};
      display:flex;
      align-items:center;
      justify-content:center;
      transition:transform 180ms cubic-bezier(0.16, 1, 0.3, 1);
      transform:${isSelected ? 'scale(1.06)' : 'scale(1)'};
      position:relative;
    ">
      <svg width="${iconDim}" height="${iconDim}" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${glyphMarkup}
      </svg>
    </div>
  `;

  return L.divIcon({
    className: 'rupantara-craft-marker',
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2 + 4)],
  });
}

/**
 * Builds a clean, XSS-safe DOM node for Leaflet marker popups using createElement / textContent.
 */
function buildSafePopupElement(point: CraftMapPoint): HTMLElement {
  const style = CRAFT_CATEGORY_STYLES[point.artCategory] || CRAFT_CATEGORY_STYLES['Tribal Art'];
  const root = document.createElement('div');
  root.className = 'rupantara-popup-card';

  const imgWrap = document.createElement('div');
  imgWrap.className = 'rupantara-popup-img-wrap';
  const img = document.createElement('img');
  img.src = point.image;
  img.alt = point.imageAlt;
  img.referrerPolicy = 'no-referrer';
  img.className = 'rupantara-popup-img';
  imgWrap.appendChild(img);
  root.appendChild(imgWrap);

  const body = document.createElement('div');
  body.className = 'rupantara-popup-body';

  const kicker = document.createElement('div');
  kicker.className = 'rupantara-popup-kicker';
  kicker.style.color = style.color;
  kicker.textContent = `${point.originLocation}, ${point.district}`;
  body.appendChild(kicker);

  const title = document.createElement('h4');
  title.className = 'rupantara-popup-title';
  title.textContent = point.name;
  body.appendChild(title);

  const desc = document.createElement('p');
  desc.className = 'rupantara-popup-desc';
  desc.textContent =
    point.summary.length > 120 ? `${point.summary.slice(0, 118).trimEnd()}…` : point.summary;
  body.appendChild(desc);

  if (point.artisans.length > 0) {
    const artisanLine = document.createElement('div');
    artisanLine.className = 'rupantara-popup-artisan';
    artisanLine.textContent = `Artisan Studio: ${point.artisans[0].studioName}`;
    body.appendChild(artisanLine);
  } else {
    const scopeLine = document.createElement('div');
    scopeLine.className = 'rupantara-popup-artisan';
    scopeLine.textContent =
      point.regionScope === 'mayurbhanj'
        ? `Heritage Cluster · ${point.district} District`
        : `Wider Odisha Heritage · ${point.district} District`;
    body.appendChild(scopeLine);
  }

  root.appendChild(body);
  return root;
}

function formatCoord(lat: number, lng: number): string {
  return `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`;
}

export function OdishaCraftMap({
  crafts,
  artisans: artisansProp,
  activeCraftId,
  onSelectCraft,
}: OdishaCraftMapProps) {
  const { artisans: contextArtisans } = useApp();
  const effectiveArtisans = artisansProp ?? contextArtisans;

  const allPoints = useMemo(
    () => buildCraftMapPoints(crafts, effectiveArtisans),
    [crafts, effectiveArtisans]
  );

  const [regionScope, setRegionScope] = useState<MapRegionScope>('mayurbhanj');
  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [tileMode, setTileMode] = useState<TileLayerMode>('osm');
  const [tileRetryNonce, setTileRetryNonce] = useState(0);
  const [tileLoadError, setTileLoadError] = useState(false);
  const [mapInitError, setMapInitError] = useState<string | null>(null);
  const [selectedPointId, setSelectedPointId] = useState<string>(
    activeCraftId || allPoints[0]?.id || 'sabai-grass'
  );

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const mayurbhanjLayerRef = useRef<L.GeoJSON | null>(null);
  const odishaLayerRef = useRef<L.GeoJSON | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const tileErrorCountRef = useRef(0);
  const tileLoadedCountRef = useRef(0);

  const mayurbhanjCount = useMemo(
    () => allPoints.filter((p) => p.regionScope === 'mayurbhanj').length,
    [allPoints]
  );

  const locationOptions = useMemo(() => {
    const mbLocations = Array.from(
      new Set(allPoints.filter((p) => p.regionScope === 'mayurbhanj').map((p) => p.blockOrTown))
    );
    const widerLocations = allPoints
      .filter((p) => p.regionScope === 'wider-odisha')
      .map((p) => ({ value: `WIDER:${p.blockOrTown}`, label: `${p.blockOrTown}, ${p.district} (Odisha)` }));
    return { mbLocations, widerLocations };
  }, [allPoints]);

  const categoryList = Object.keys(CRAFT_CATEGORY_STYLES) as CraftMapCategory[];

  // If the user searches for a wider-Odisha location/craft (like Pipili or Raghurajpur) while on Mayurbhanj scope,
  // smoothly include matching wider-Odisha crafts so they see real locations outside Mayurbhanj.
  const searchMatchesWiderOnly = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return false;
    const matchesMb = allPoints.some(
      (p) =>
        p.regionScope === 'mayurbhanj' &&
        `${p.name} ${p.originLocation} ${p.blockOrTown} ${p.district} ${p.material} ${p.craftType}`
          .toLowerCase()
          .includes(q)
    );
    const matchesWider = allPoints.some(
      (p) =>
        p.regionScope === 'wider-odisha' &&
        `${p.name} ${p.originLocation} ${p.blockOrTown} ${p.district} ${p.material} ${p.craftType}`
          .toLowerCase()
          .includes(q)
    );
    return !matchesMb && matchesWider;
  }, [allPoints, searchQuery]);

  const effectiveScope: MapRegionScope =
    regionScope === 'odisha' ||
    locationFilter === 'WIDER_ALL' ||
    locationFilter.startsWith('WIDER:') ||
    searchMatchesWiderOnly
      ? 'odisha'
      : 'mayurbhanj';

  const filteredPoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPoints.filter((point) => {
      if (effectiveScope === 'mayurbhanj' && point.regionScope !== 'mayurbhanj') {
        return false;
      }
      if (locationFilter === 'MAYURBHANJ_ALL' && point.regionScope !== 'mayurbhanj') {
        return false;
      }
      if (locationFilter === 'WIDER_ALL' && point.regionScope !== 'wider-odisha') {
        return false;
      }
      if (locationFilter.startsWith('MB:')) {
        const town = locationFilter.slice(3);
        if (point.regionScope !== 'mayurbhanj' || point.blockOrTown !== town) return false;
      }
      if (locationFilter.startsWith('WIDER:')) {
        const town = locationFilter.slice(6);
        if (point.regionScope !== 'wider-odisha' || point.blockOrTown !== town) return false;
      }
      if (categoryFilter !== 'ALL' && point.artCategory !== categoryFilter) {
        return false;
      }
      if (q) {
        const artisanNames = point.artisans.map((a) => `${a.name} ${a.studioName} ${a.village}`).join(' ');
        const hay = `${point.name} ${point.subtitle} ${point.originLocation} ${point.blockOrTown} ${point.district} ${point.material} ${point.craftType} ${point.artCategory} ${artisanNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allPoints, effectiveScope, locationFilter, categoryFilter, searchQuery]);

  const selectedPoint = useMemo(() => {
    return (
      filteredPoints.find((p) => p.id === selectedPointId) ||
      allPoints.find((p) => p.id === selectedPointId) ||
      filteredPoints[0] ||
      allPoints[0]
    );
  }, [filteredPoints, allPoints, selectedPointId]);

  const fitToScopeBounds = useCallback((scope: MapRegionScope, animate = true) => {
    const map = mapRef.current;
    if (!map) return;
    const targetLayer = scope === 'odisha' ? odishaLayerRef.current : mayurbhanjLayerRef.current;
    if (targetLayer) {
      const bounds = targetLayer.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, {
          padding: scope === 'odisha' ? [26, 26] : [30, 30],
          animate,
          duration: 0.65,
          maxZoom: scope === 'odisha' ? 8 : 10,
        });
      }
    }
  }, []);

  const focusOnPoint = useCallback(
    (point: CraftMapPoint, openPopup = true) => {
      setSelectedPointId(point.id);
      if (point.regionScope === 'wider-odisha' && regionScope !== 'odisha') {
        setRegionScope('odisha');
      }
      if (point.craftId && onSelectCraft) {
        const craftMatch = crafts.find((c) => c.id === point.craftId);
        if (craftMatch) onSelectCraft(craftMatch);
      }

      const map = mapRef.current;
      if (map) {
        const targetZoom = point.regionScope === 'mayurbhanj' ? Math.max(map.getZoom(), 10) : Math.max(map.getZoom(), 9);
        map.flyTo([point.lat, point.lng], targetZoom, {
          animate: true,
          duration: 0.6,
        });
      }
      if (openPopup) {
        window.setTimeout(() => {
          const marker = markersByIdRef.current.get(point.id);
          if (marker && mapRef.current?.hasLayer(marker)) {
            marker.openPopup();
          }
        }, 120);
      }
    },
    [crafts, onSelectCraft, regionScope]
  );

  // Initialize Leaflet map + real GeoJSON district & state boundaries
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    try {
      const map = L.map(container, {
        center: [21.933, 86.52],
        zoom: 9,
        minZoom: 6,
        maxZoom: 18,
        zoomControl: false,
        scrollWheelZoom: true,
        attributionControl: true,
      });

      // Official Odisha State GeoJSON boundary (regional context)
      const odishaLayer = L.geoJSON(ODISHA_STATE_GEOJSON, {
        style: {
          color: '#58635D',
          weight: 1.5,
          opacity: 0.65,
          dashArray: '5 5',
          fillColor: '#E9E5DC',
          fillOpacity: 0.06,
        },
        interactive: false,
      }).addTo(map);

      // Official Mayurbhanj District GeoJSON boundary (primary highlighted district)
      const mayurbhanjLayer = L.geoJSON(MAYURBHANJ_DISTRICT_GEOJSON, {
        style: {
          color: '#1B3B2F',
          weight: 2.6,
          opacity: 0.92,
          fillColor: '#1B3B2F',
          fillOpacity: 0.08,
        },
      }).addTo(map);

      mayurbhanjLayer.bindTooltip('Mayurbhanj District, Odisha (Official OSM Boundary)', {
        sticky: true,
        direction: 'top',
        className: 'rupantara-boundary-tooltip',
      });

      const markersLayer = L.layerGroup().addTo(map);

      mapRef.current = map;
      odishaLayerRef.current = odishaLayer;
      mayurbhanjLayerRef.current = mayurbhanjLayer;
      markersLayerRef.current = markersLayer;

      // Fit strictly to the real Mayurbhanj GeoJSON polygon on initial load
      const mbBounds = mayurbhanjLayer.getBounds();
      if (mbBounds.isValid()) {
        map.fitBounds(mbBounds, { padding: [30, 30], animate: false, maxZoom: 10 });
      }

      // Keep Leaflet layout sharp across responsive breakpoints
      const observer = new ResizeObserver(() => {
        map.invalidateSize({ pan: false });
      });
      observer.observe(container);

      return () => {
        observer.disconnect();
        map.remove();
        mapRef.current = null;
        tileLayerRef.current = null;
        mayurbhanjLayerRef.current = null;
        odishaLayerRef.current = null;
        markersLayerRef.current = null;
        markersByIdRef.current.clear();
      };
    } catch (err) {
      setMapInitError(
        err instanceof Error
          ? err.message
          : 'Unable to initialize the interactive map in this browser.'
      );
      return undefined;
    }
  }, []);

  // Manage OpenStreetMap / OpenTopoMap tile layer with graceful error recovery
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    tileErrorCountRef.current = 0;
    tileLoadedCountRef.current = 0;
    setTileLoadError(false);

    const cfg = TILE_CONFIGS[tileMode];
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      subdomains: cfg.subdomains ?? 'abc',
      crossOrigin: true,
    });

    layer.on('tileload', () => {
      tileLoadedCountRef.current += 1;
      if (tileLoadedCountRef.current >= 1) {
        setTileLoadError(false);
      }
    });

    layer.on('tileerror', () => {
      tileErrorCountRef.current += 1;
      if (tileLoadedCountRef.current === 0 && tileErrorCountRef.current >= 3) {
        setTileLoadError(true);
      }
    });

    layer.addTo(map);
    layer.bringToBack();
    tileLayerRef.current = layer;

    return () => {
      if (mapRef.current && layer) {
        mapRef.current.removeLayer(layer);
      }
    };
  }, [tileMode, tileRetryNonce]);

  // Adjust boundary visual emphasis and viewport whenever scope switches
  useEffect(() => {
    const mbLayer = mayurbhanjLayerRef.current;
    const odLayer = odishaLayerRef.current;
    if (mbLayer) {
      mbLayer.setStyle({
        color: '#1B3B2F',
        weight: effectiveScope === 'odisha' ? 2.8 : 2.5,
        opacity: 0.95,
        fillColor: '#1B3B2F',
        fillOpacity: effectiveScope === 'odisha' ? 0.14 : 0.07,
      });
    }
    if (odLayer) {
      odLayer.setStyle({
        color: '#58635D',
        weight: effectiveScope === 'odisha' ? 2 : 1.3,
        opacity: effectiveScope === 'odisha' ? 0.8 : 0.45,
        dashArray: effectiveScope === 'odisha' ? '6 4' : '4 6',
        fillColor: '#E9E5DC',
        fillOpacity: effectiveScope === 'odisha' ? 0.08 : 0.03,
      });
    }

    if (locationFilter === 'ALL' || locationFilter === 'MAYURBHANJ_ALL' || locationFilter === 'WIDER_ALL') {
      fitToScopeBounds(effectiveScope, true);
    }
  }, [effectiveScope, locationFilter, fitToScopeBounds]);

  // Render clickable craft markers synced with filters & selected state
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = markersLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    markersByIdRef.current.clear();

    for (const point of filteredPoints) {
      const isSelected = selectedPoint?.id === point.id;
      const marker = L.marker([point.lat, point.lng], {
        icon: createCraftMarkerIcon(point, isSelected),
        zIndexOffset: isSelected ? 1000 : point.regionScope === 'mayurbhanj' ? 200 : 100,
        title: `${point.name} — ${point.originLocation}, ${point.district}`,
        alt: `${point.name} marker at ${point.originLocation}, ${point.district}`,
      });

      marker.bindTooltip(`${point.name} · ${point.blockOrTown}`, {
        direction: 'top',
        offset: [0, -18],
        opacity: 0.96,
        className: 'rupantara-marker-tooltip',
      });

      marker.bindPopup(() => buildSafePopupElement(point), {
        maxWidth: 270,
        minWidth: 230,
        className: 'rupantara-leaflet-popup',
        autoPanPadding: [24, 24],
      });

      marker.on('click', () => {
        setSelectedPointId(point.id);
        if (point.craftId && onSelectCraft) {
          const craftMatch = crafts.find((c) => c.id === point.craftId);
          if (craftMatch) onSelectCraft(craftMatch);
        }
      });

      marker.addTo(layerGroup);
      markersByIdRef.current.set(point.id, marker);
    }
  }, [filteredPoints, selectedPoint?.id, crafts, onSelectCraft]);

  const handleScopeSwitch = (nextScope: MapRegionScope) => {
    setRegionScope(nextScope);
    if (nextScope === 'mayurbhanj' && (locationFilter === 'WIDER_ALL' || locationFilter.startsWith('WIDER:'))) {
      setLocationFilter('ALL');
    }
    if (nextScope === 'mayurbhanj' && selectedPoint?.regionScope === 'wider-odisha') {
      const firstMb = allPoints.find((p) => p.regionScope === 'mayurbhanj');
      if (firstMb) setSelectedPointId(firstMb.id);
    }
    window.setTimeout(() => fitToScopeBounds(nextScope, true), 40);
  };

  const handleLocationFilterChange = (val: string) => {
    setLocationFilter(val);
    if (val === 'WIDER_ALL' || val.startsWith('WIDER:')) {
      setRegionScope('odisha');
    } else if (val === 'MAYURBHANJ_ALL' || val.startsWith('MB:')) {
      setRegionScope('mayurbhanj');
    }

    if (val.startsWith('MB:') || val.startsWith('WIDER:')) {
      const town = val.includes(':') ? val.split(':')[1] : '';
      const target = allPoints.find((p) => p.blockOrTown === town);
      if (target) {
        window.setTimeout(() => focusOnPoint(target, true), 80);
      }
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setLocationFilter('ALL');
    setCategoryFilter('ALL');
    setRegionScope('mayurbhanj');
    const firstMb = allPoints.find((p) => p.regionScope === 'mayurbhanj');
    if (firstMb) setSelectedPointId(firstMb.id);
    window.setTimeout(() => fitToScopeBounds('mayurbhanj', true), 40);
  };

  const hasActiveFilters =
    searchQuery.trim().length > 0 || locationFilter !== 'ALL' || categoryFilter !== 'ALL';

  return (
    <section
      aria-label="Interactive Craft Discovery Map of Mayurbhanj and Odisha"
      className="bg-[#FFFFFF] border border-[#1B3B2F]/14 overflow-hidden"
    >
      {/* Editorial Header & Scope Switcher */}
      <div className="p-5 sm:p-7 border-b border-[#1B3B2F]/12 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs uppercase tracking-[0.2em] text-[#B85A3F] font-semibold">
              Geographical Craft Atlas · OpenStreetMap &amp; Official Boundaries
            </p>
            <h2 className="font-serif text-2xl sm:text-3xl text-[#1C2420] leading-tight">
              {effectiveScope === 'mayurbhanj'
                ? 'Explore Mayurbhanj Craft Origins by Geography'
                : 'Odisha Cultural Craft Atlas — Mayurbhanj & Wider Heritage Clusters'}
            </h2>
            <p className="text-sm text-[#58635D] leading-relaxed">
              {effectiveScope === 'mayurbhanj'
                ? 'Explore real roads, towns, rivers, and official Mayurbhanj district boundaries. Click any craft marker to inspect verified origin villages, photographs, and artisan studios.'
                : 'Viewing official Odisha state and Mayurbhanj district boundaries together — locating Pipili Appliqué, Raghurajpur Pattachitra, Sambalpuri Ikat, and Saura Mural Art in their true Odisha districts.'}
            </p>
          </div>

          {/* Interactive Scope Segmented Control */}
          <div
            role="group"
            aria-label="Map geographical scope"
            className="inline-flex items-center p-1 bg-[#F1EFEA] border border-[#1B3B2F]/14 self-start lg:self-end shrink-0"
          >
            <button
              type="button"
              onClick={() => handleScopeSwitch('mayurbhanj')}
              className={`px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                effectiveScope === 'mayurbhanj'
                  ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                  : 'text-[#58635D] hover:text-[#1C2420]'
              }`}
            >
              Mayurbhanj District ({mayurbhanjCount})
            </button>
            <button
              type="button"
              onClick={() => handleScopeSwitch('odisha')}
              className={`px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                effectiveScope === 'odisha'
                  ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                  : 'text-[#58635D] hover:text-[#1C2420]'
              }`}
            >
              All Odisha Crafts ({allPoints.length})
            </button>
          </div>
        </div>

        {/* Search + Location Filter + Quick Reset Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search
              className="w-4 h-4 text-[#58635D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search craft, village, or town (e.g. Gohaldihi, Kuliana, Khiching, Pipili)..."
              aria-label="Search craft origins on map"
              className="w-full pl-10 pr-9 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/18 text-sm text-[#1C2420] placeholder:text-[#58635D]/75 focus:outline-none focus:border-[#1B3B2F] focus:bg-[#FFFFFF]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear map search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#58635D] hover:text-[#1C2420] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-4 relative">
            <MapPin
              className="w-4 h-4 text-[#B85A3F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <select
              value={locationFilter}
              onChange={(e) => handleLocationFilterChange(e.target.value)}
              aria-label="Filter by origin location or district"
              className="w-full pl-9 pr-4 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/18 text-sm text-[#1C2420] focus:outline-none focus:border-[#1B3B2F] focus:bg-[#FFFFFF] cursor-pointer"
            >
              <option value="ALL">
                {effectiveScope === 'mayurbhanj'
                  ? 'All Mayurbhanj Locations'
                  : 'All Odisha Locations'}
              </option>
              <optgroup label="Mayurbhanj District Clusters">
                <option value="MAYURBHANJ_ALL">All Mayurbhanj District</option>
                {locationOptions.mbLocations.map((town) => (
                  <option key={town} value={`MB:${town}`}>
                    {town}, Mayurbhanj
                  </option>
                ))}
              </optgroup>
              <optgroup label="Wider Odisha Heritage (Outside Mayurbhanj)">
                <option value="WIDER_ALL">All Wider Odisha Crafts</option>
                {locationOptions.widerLocations.map((loc) => (
                  <option key={loc.value} value={loc.value}>
                    {loc.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="md:col-span-2 flex items-center justify-end gap-2">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="w-full px-3.5 py-2.5 border border-[#1B3B2F]/22 text-xs font-semibold text-[#1B3B2F] hover:bg-[#F1EFEA] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Map</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => fitToScopeBounds(effectiveScope, true)}
                className="w-full px-3.5 py-2.5 border border-[#1B3B2F]/18 text-xs font-medium text-[#58635D] hover:text-[#1B3B2F] hover:bg-[#F8F7F4] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Fit Boundary</span>
              </button>
            )}
          </div>
        </div>

        {/* Craft Category Filter & Legend Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              categoryFilter === 'ALL'
                ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                : 'bg-[#F8F7F4] text-[#58635D] border border-[#1B3B2F]/14 hover:text-[#1C2420]'
            }`}
          >
            All Categories
          </button>
          {categoryList.map((cat) => {
            const style = CRAFT_CATEGORY_STYLES[cat];
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(active ? 'ALL' : cat)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1C2420] text-[#F8F7F4]'
                    : 'bg-[#FFFFFF] text-[#58635D] border border-[#1B3B2F]/14 hover:border-[#1B3B2F]/35 hover:text-[#1C2420]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: style.color }}
                />
                <span>{cat}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Workspace: Interactive Leaflet Map + Editorial Craft Origin Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Map Column */}
        <div className="lg:col-span-8 flex flex-col border-b lg:border-b-0 lg:border-r border-[#1B3B2F]/12">
          <div className="relative h-[420px] sm:h-[500px] lg:h-[560px] w-full bg-[#ECEAE2] isolate z-0">
            {mapInitError ? (
              <div className="h-full w-full flex flex-col items-center justify-center p-8 text-center space-y-3 bg-[#F8F7F4]">
                <AlertTriangle className="w-7 h-7 text-[#B85A3F]" />
                <p className="font-serif text-xl text-[#1C2420]">
                  Interactive map could not be initialized
                </p>
                <p className="text-sm text-[#58635D] max-w-md">{mapInitError}</p>
                <p className="text-xs text-[#58635D]">
                  You can still select any verified craft location from the index below.
                </p>
              </div>
            ) : (
              <div
                ref={mapContainerRef}
                className="h-full w-full z-0"
                aria-label="Interactive OpenStreetMap craft origin map"
              />
            )}

            {/* Graceful Tile Load Fallback Notice */}
            {tileLoadError && !mapInitError && (
              <div className="absolute top-3 left-3 right-16 z-[400] bg-[#FFFFFF]/95 border border-[#B85A3F]/35 px-3.5 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs text-[#1C2420]">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#B85A3F] shrink-0" />
                  <span>
                    Map street tiles are temporarily unavailable — displaying official GeoJSON district boundaries and verified craft pins.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTileRetryNonce((n) => n + 1)}
                    className="px-2.5 py-1 bg-[#1B3B2F] text-[#F8F7F4] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry Tiles</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTileMode((m) => (m === 'osm' ? 'topo' : 'osm'))}
                    className="px-2.5 py-1 border border-[#1B3B2F]/25 text-[#1B3B2F] font-medium cursor-pointer"
                  >
                    Switch Layer
                  </button>
                </div>
              </div>
            )}

            {/* Custom Map Controls (Zoom In, Zoom Out, Fit Boundary, Layer Switch) */}
            {!mapInitError && (
              <div className="absolute top-3 right-3 z-[400] flex flex-col gap-1.5">
                <div className="flex flex-col bg-[#FFFFFF] border border-[#1B3B2F]/20 shadow-sm">
                  <button
                    type="button"
                    onClick={() => mapRef.current?.zoomIn()}
                    aria-label="Zoom in map"
                    title="Zoom in"
                    className="w-9 h-9 flex items-center justify-center text-[#1C2420] hover:bg-[#F1EFEA] transition-colors border-b border-[#1B3B2F]/12 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => mapRef.current?.zoomOut()}
                    aria-label="Zoom out map"
                    title="Zoom out"
                    className="w-9 h-9 flex items-center justify-center text-[#1C2420] hover:bg-[#F1EFEA] transition-colors border-b border-[#1B3B2F]/12 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => fitToScopeBounds(effectiveScope, true)}
                    aria-label="Reset map view to boundary"
                    title="Fit boundary view"
                    className="w-9 h-9 flex items-center justify-center text-[#1C2420] hover:bg-[#F1EFEA] transition-colors cursor-pointer"
                  >
                    <Compass className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setTileMode((prev) => (prev === 'osm' ? 'topo' : 'osm'))}
                  title={`Switch map style (current: ${TILE_CONFIGS[tileMode].label})`}
                  aria-label="Switch OpenStreetMap tile style"
                  className="px-2.5 py-2 bg-[#FFFFFF] border border-[#1B3B2F]/20 shadow-sm text-[11px] font-semibold text-[#1B3B2F] hover:bg-[#F1EFEA] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">
                    {tileMode === 'osm' ? 'Terrain' : 'Streets'}
                  </span>
                </button>
              </div>
            )}

            {/* Subtle Boundary Key (Bottom Left above OSM Attribution) */}
            {!mapInitError && (
              <div className="hidden sm:flex absolute bottom-3 left-3 z-[400] bg-[#FFFFFF]/92 backdrop-blur-xs border border-[#1B3B2F]/16 px-3 py-1.5 items-center gap-3 text-[11px] text-[#58635D]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 bg-[#1B3B2F] inline-block" aria-hidden="true" />
                  <span className="font-medium text-[#1C2420]">Mayurbhanj Boundary</span>
                </span>
                {effectiveScope === 'odisha' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-3.5 h-0 border-t-2 border-dashed border-[#58635D] inline-block"
                        aria-hidden="true"
                      />
                      <span>Odisha State</span>
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Quick-Select Verified Location Strip (Mobile & Keyboard Accessible) */}
          <div className="px-4 py-3.5 bg-[#F8F7F4] border-t border-[#1B3B2F]/10 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-[#58635D]">
              <span className="font-medium text-[#1C2420] tabular-nums">
                Showing {filteredPoints.length} verified craft{' '}
                {filteredPoints.length === 1 ? 'origin' : 'origins'}
              </span>
              <span className="text-[11px]">
                Select a pin or location below to inspect origin details
              </span>
            </div>

            {filteredPoints.length === 0 ? (
              <div className="py-2 flex items-center justify-between gap-3 text-xs text-[#58635D]">
                <span>No craft origins matched your current filter combination.</span>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-[#1B3B2F] font-semibold underline cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {filteredPoints.map((pt) => {
                  const style =
                    CRAFT_CATEGORY_STYLES[pt.artCategory] || CRAFT_CATEGORY_STYLES['Tribal Art'];
                  const isActive = selectedPoint?.id === pt.id;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => focusOnPoint(pt, true)}
                      className={`px-3 py-1.5 text-xs transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-[#1B3B2F] text-[#F8F7F4] font-semibold'
                          : 'bg-[#FFFFFF] text-[#1C2420] border border-[#1B3B2F]/14 hover:border-[#1B3B2F]/45'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: isActive ? '#C8A253' : style.color,
                        }}
                      />
                      <span>{pt.blockOrTown}</span>
                      <span className={isActive ? 'text-[#D3DDD8]' : 'text-[#58635D]'}>
                        · {pt.name.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Synchronized Editorial Craft Origin Detail Panel */}
        <aside className="lg:col-span-4 flex flex-col justify-between bg-[#F8F7F4]">
          {selectedPoint ? (
            <>
              <div className="flex flex-col">
                {/* Craft Photograph */}
                <div className="relative aspect-[16/10] bg-[#EAE6DC] overflow-hidden border-b border-[#1B3B2F]/10">
                  <SafeImage
                    src={selectedPoint.image}
                    alt={selectedPoint.imageAlt}
                    className="w-full h-full object-cover"
                  />
                  {selectedPoint.photoCount > 1 && (
                    <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 bg-[#10231C]/82 text-[#F8F7F4] text-[10px] font-medium">
                      <Images className="w-3 h-3 text-[#C8A253]" />
                      <span>{selectedPoint.photoCount} photos</span>
                    </span>
                  )}
                </div>

                {/* Metadata & Narrative */}
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span
                        className="font-semibold"
                        style={{
                          color:
                            CRAFT_CATEGORY_STYLES[selectedPoint.artCategory]?.color || '#B85A3F',
                        }}
                      >
                        {selectedPoint.artCategory}
                      </span>
                      <span aria-hidden="true" className="text-[#58635D]">
                        ·
                      </span>
                      <span className="text-[#58635D]">
                        {selectedPoint.regionScope === 'mayurbhanj'
                          ? 'Mayurbhanj District'
                          : `${selectedPoint.district} District, Odisha`}
                      </span>
                    </div>

                    <h3 className="font-serif text-2xl sm:text-[26px] text-[#1C2420] leading-snug">
                      {selectedPoint.name}
                    </h3>

                    <div className="flex items-start gap-1.5 text-xs text-[#1B3B2F] font-medium">
                      <MapPin className="w-3.5 h-3.5 text-[#B85A3F] shrink-0 mt-0.5" />
                      <span>
                        {selectedPoint.originLocation}, {selectedPoint.district},{' '}
                        {selectedPoint.state}
                      </span>
                    </div>

                    <p className="font-mono text-[11px] text-[#58635D] tabular-nums">
                      GPS: {formatCoord(selectedPoint.lat, selectedPoint.lng)}
                    </p>
                  </div>

                  <p className="text-sm text-[#58635D] leading-relaxed">{selectedPoint.summary}</p>

                  {/* Materials & Provenance */}
                  <div className="pt-3.5 border-t border-[#1B3B2F]/10 space-y-2 text-xs">
                    <div>
                      <span className="text-[#58635D]">Materials: </span>
                      <span className="text-[#1C2420] font-medium">{selectedPoint.material}</span>
                    </div>
                    <div>
                      <span className="text-[#58635D]">Origin Community: </span>
                      <span className="text-[#1C2420]">{selectedPoint.communityContext}</span>
                    </div>
                  </div>

                  {/* Artisan Information (When Available) */}
                  <div className="pt-3.5 border-t border-[#1B3B2F]/10 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1B3B2F]">
                      <UserCheck className="w-3.5 h-3.5 text-[#B85A3F]" />
                      <span>
                        {selectedPoint.artisans.length > 0
                          ? `Associated Artisan ${selectedPoint.artisans.length === 1 ? 'Studio' : 'Studios'} (${selectedPoint.artisans.length})`
                          : 'Regional Heritage Note'}
                      </span>
                    </div>

                    {selectedPoint.artisans.length > 0 ? (
                      <div className="space-y-2.5">
                        {selectedPoint.artisans.slice(0, 2).map((artisan) => (
                          <div
                            key={artisan.id}
                            className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-3 flex items-start gap-3"
                          >
                            <div className="w-11 h-11 shrink-0 bg-[#F1EFEA] overflow-hidden">
                              <SafeImage
                                src={artisan.image}
                                alt={artisan.studioName}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-xs font-semibold text-[#1C2420] truncate">
                                {artisan.studioName}
                              </p>
                              <p className="text-[11px] text-[#58635D] truncate">
                                {artisan.village}, {artisan.district} · {artisan.experienceYears} yrs
                                craft lineage
                              </p>
                              <p className="text-[11px] text-[#1B3B2F]">
                                {artisan.availabilityStatus || 'Available'}
                                {artisan.typicalTurnaroundDays
                                  ? ` · ~${artisan.typicalTurnaroundDays} days custom lead time`
                                  : ''}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#58635D] leading-relaxed bg-[#FFFFFF] border border-[#1B3B2F]/10 p-3">
                        {selectedPoint.verifiedNote}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Footer */}
              <div className="p-5 sm:p-6 pt-4 border-t border-[#1B3B2F]/10 bg-[#FFFFFF] flex flex-wrap gap-2.5">
                {selectedPoint.craftId ? (
                  <>
                    <Link
                      to={`/heritage/${selectedPoint.craftId}`}
                      className="flex-1 min-w-[140px] px-4 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-xs font-semibold hover:bg-[#132A21] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <span>Explore Craft Story</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      to={`/marketplace?craft=${selectedPoint.craftId}`}
                      className="flex-1 min-w-[130px] px-4 py-2.5 border border-[#1B3B2F]/25 text-[#1B3B2F] text-xs font-semibold hover:bg-[#F1EFEA] transition-colors inline-flex items-center justify-center whitespace-nowrap"
                    >
                      Shop Pieces
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      to={`/customize?prompt=${encodeURIComponent(
                        selectedPoint.customizePrompt ||
                          `Create a contemporary craft piece inspired by ${selectedPoint.name} from ${selectedPoint.originLocation}, Odisha`
                      )}`}
                      className="flex-1 min-w-[160px] px-4 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-xs font-semibold hover:bg-[#132A21] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#C8A253]" />
                      <span>Design in KalaMorph</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleScopeSwitch('mayurbhanj')}
                      className="px-4 py-2.5 border border-[#1B3B2F]/25 text-[#1B3B2F] text-xs font-semibold hover:bg-[#F1EFEA] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Back to Mayurbhanj
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="p-6 text-sm text-[#58635D]">
              Click any craft marker on the map to view its origin village, photograph, and cultural details.
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
