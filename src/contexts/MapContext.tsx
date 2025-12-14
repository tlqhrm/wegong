import { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { NaverMapWebView } from '../components/NaverMapWebView';
import { UserLocation } from '../types';

interface MapBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface MapContextType {
  /** 지도 표시 여부 */
  isMapVisible: boolean;
  /** 지도 표시 (bounds: 지도 영역 좌표) */
  showMap: (bounds: MapBounds) => void;
  /** 지도 숨김 */
  hideMap: () => void;
  /** 지도 영역 업데이트 */
  updateMapBounds: (bounds: MapBounds) => void;
  /** 내 위치 업데이트 */
  setMyLocation: (location: { latitude: number; longitude: number } | null) => void;
  /** 내가 보는 방향 업데이트 */
  setHeading: (heading: number | null) => void;
  /** 다른 사용자 위치 업데이트 */
  setOtherLocations: (locations: UserLocation[]) => void;
}

const MapContext = createContext<MapContextType | null>(null);

export function useMapContext() {
  const context = useContext(MapContext);
  if (!context) {
    throw new Error('useMapContext must be used within MapProvider');
  }
  return context;
}

interface MapProviderProps {
  children: ReactNode;
}

export function MapProvider({ children }: MapProviderProps) {
  const [isMapVisible, setIsMapVisible] = useState(false);
  const [mapBounds, setMapBounds] = useState<MapBounds | null>(null);
  const [myLocation, setMyLocationState] = useState<{ latitude: number; longitude: number } | null>(null);
  const [heading, setHeadingState] = useState<number | null>(null);
  const [otherLocations, setOtherLocationsState] = useState<UserLocation[]>([]);

  const showMap = useCallback((bounds: MapBounds) => {
    setMapBounds(bounds);
    setIsMapVisible(true);
  }, []);

  const hideMap = useCallback(() => {
    setIsMapVisible(false);
  }, []);

  const updateMapBounds = useCallback((bounds: MapBounds) => {
    setMapBounds(bounds);
  }, []);

  const setMyLocation = useCallback((location: { latitude: number; longitude: number } | null) => {
    setMyLocationState(location);
  }, []);

  const setHeading = useCallback((h: number | null) => {
    setHeadingState(h);
  }, []);

  const setOtherLocations = useCallback((locations: UserLocation[]) => {
    setOtherLocationsState(locations);
  }, []);

  return (
    <MapContext.Provider
      value={{
        isMapVisible,
        showMap,
        hideMap,
        updateMapBounds,
        setMyLocation,
        setHeading,
        setOtherLocations,
      }}
    >
      {children}
      {/* 지도는 항상 마운트되어 있고, 보이기/숨기기 + 위치만 조절 */}
      <View
        style={[
          styles.mapContainer,
          isMapVisible && mapBounds ? {
            top: mapBounds.y,
            left: mapBounds.x,
            width: mapBounds.width,
            height: mapBounds.height,
            display: 'flex',
          } : {
            display: 'none',
          }
        ]}
        pointerEvents={isMapVisible ? 'auto' : 'none'}
      >
        <NaverMapWebView
          myLocation={myLocation}
          heading={heading}
          otherLocations={otherLocations}
        />
      </View>
    </MapContext.Provider>
  );
}

const styles = StyleSheet.create({
  mapContainer: {
    position: 'absolute',
    zIndex: 1000,
    borderRadius: 12,
    overflow: 'hidden',
  },
});