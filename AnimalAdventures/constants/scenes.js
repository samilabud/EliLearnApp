/**
 * Places a child can build a scene in. Each is just two colors, sky over
 * ground, so they cost nothing to load. The first is the default.
 */
export const SCENE_BACKGROUNDS = [
  { key: 'meadow', nameKey: 'placeMeadow', sky: '#8ECBEE', ground: '#8FCB6B' },
  { key: 'beach', nameKey: 'placeBeach', sky: '#9ADCF5', ground: '#F2D694' },
  { key: 'sea', nameKey: 'placeSea', sky: '#4FB3D9', ground: '#1F6F9F' },
  { key: 'snow', nameKey: 'placeSnow', sky: '#B7D3EA', ground: '#F4FAFF' },
  { key: 'night', nameKey: 'placeNight', sky: '#27356B', ground: '#3F6B4A' },
];

export const isSceneBackground = key =>
  SCENE_BACKGROUNDS.some(b => b.key === key);
