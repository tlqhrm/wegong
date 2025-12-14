import { useState, useEffect, useCallback } from 'react';
import * as ExpoLocation from 'expo-location';
import {
  checkAllPermissions,
  requestAllPermissions,
  showPermissionDeniedAlert,
  startTracking,
  stopTracking,
  getCurrentLocation,
  getLastLocation,
  setCurrentRoom,
  PermissionStatus
} from '../services/location';
import { initDatabase } from '../services/database';
import { socketService } from '../services/socket';
import { UserLocation } from '../types';

interface UseLocationReturn {
  myLocation: ExpoLocation.LocationObject | null;
  heading: number | null; // 0-360도, 북쪽이 0
  otherLocations: UserLocation[];
  isTracking: boolean;
  isConnected: boolean;
  permissionGranted: boolean;
  permissionStatus: PermissionStatus | null;
  requestPermissions: () => Promise<boolean>;
  startLocationTracking: (roomId: string, userId: string, nickname: string) => Promise<void>;
  stopLocationTracking: () => Promise<void>;
  refreshLocation: () => Promise<void>;
}

export function useLocation(): UseLocationReturn {
  const [myLocation, setMyLocation] = useState<ExpoLocation.LocationObject | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [otherLocations, setOtherLocations] = useState<UserLocation[]>([]);
  const [isTracking, setIsTracking] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<PermissionStatus | null>(null);

  // 초기화
  useEffect(() => {
    const init = async () => {
      try {
        console.log('[useLocation] 초기화 시작');

        // DB 초기화 (실패해도 계속 진행)
        try {
          await initDatabase();
          console.log('[useLocation] DB 초기화 완료');
        } catch (dbError) {
          console.warn('[useLocation] DB 초기화 실패 (무시하고 계속):', dbError);
        }

        const status = await checkAllPermissions();
        console.log('[useLocation] 권한 체크 완료:', JSON.stringify(status));
        setPermissionStatus(status);
        setPermissionGranted(status.allGranted);

        if (status.allGranted) {
          console.log('[useLocation] 현재 위치 가져오기...');
          const location = await getCurrentLocation();
          if (location) {
            setMyLocation(location);
            console.log('[useLocation] 현재 위치 설정 완료');
          }
        }
        console.log('[useLocation] 초기화 완료');
      } catch (error) {
        console.error('[useLocation] 초기화 실패:', error);
        // 권한 상태만이라도 설정
        try {
          const status = await checkAllPermissions();
          setPermissionStatus(status);
          setPermissionGranted(status.allGranted);
        } catch {}
      }
    };

    init();
  }, []);

  // 권한 요청
  const requestPermissions = useCallback(async (): Promise<boolean> => {
    const status = await requestAllPermissions();
    setPermissionStatus(status);
    setPermissionGranted(status.allGranted);

    if (!status.allGranted) {
      showPermissionDeniedAlert(status);
    }

    return status.allGranted;
  }, []);

  // 소켓 이벤트 구독
  useEffect(() => {
    const unsubLocation = socketService.onLocationUpdate((locations) => {
      setOtherLocations(locations);
    });

    const unsubConnection = socketService.onConnectionChange((connected) => {
      setIsConnected(connected);
    });

    return () => {
      unsubLocation();
      unsubConnection();
    };
  }, []);

  // 내 위치 주기적 업데이트 (UI용)
  useEffect(() => {
    if (!isTracking) return;

    const interval = setInterval(() => {
      const location = getLastLocation();
      if (location) {
        setMyLocation(location);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isTracking]);

  // 방향(heading) 추적
  useEffect(() => {
    if (!isTracking || !permissionGranted) return;

    let headingSubscription: ExpoLocation.LocationSubscription | null = null;

    const startHeadingWatch = async () => {
      try {
        headingSubscription = await ExpoLocation.watchHeadingAsync((headingData) => {
          // trueHeading: 진북 기준 (GPS 보정), magHeading: 자북 기준
          // trueHeading이 -1이면 GPS 보정이 안된 상태 -> magHeading 사용
          const newHeading = headingData.trueHeading >= 0
            ? headingData.trueHeading
            : headingData.magHeading;
          setHeading(Math.round(newHeading));
        });
        console.log('[useLocation] Heading 추적 시작');
      } catch (error) {
        console.error('[useLocation] Heading 추적 실패:', error);
      }
    };

    startHeadingWatch();

    return () => {
      if (headingSubscription) {
        headingSubscription.remove();
        console.log('[useLocation] Heading 추적 중지');
      }
    };
  }, [isTracking, permissionGranted]);

  // 추적 시작
  const startLocationTracking = useCallback(async (roomId: string, userId: string, nickname: string) => {
    if (!permissionGranted) {
      console.error('[useLocation] 권한 없음');
      return;
    }

    try {
      console.log('[useLocation] 추적 시작 준비...');

      // 방 정보 저장 (HeadlessTask에서 사용)
      await setCurrentRoom(roomId, userId, nickname);
      console.log('[useLocation] 방 정보 저장 완료');

      // 소켓 연결
      socketService.connect(roomId, userId, nickname);
      console.log('[useLocation] 소켓 연결 시작');

      // 위치 추적 시작
      console.log('[useLocation] startTracking 호출...');
      await startTracking();
      console.log('[useLocation] startTracking 완료');

      setIsTracking(true);
    } catch (error) {
      console.error('[useLocation] 추적 시작 실패:', error);
      // 크래시 방지 - 소켓은 연결 유지
    }
  }, [permissionGranted]);

  // 추적 중지
  const stopLocationTracking = useCallback(async () => {
    socketService.disconnect();
    await stopTracking();
    setIsTracking(false);
    setOtherLocations([]);
  }, []);

  // 위치 새로고침
  const refreshLocation = useCallback(async () => {
    const location = await getCurrentLocation();
    if (location) {
      setMyLocation(location);
    }
  }, []);

  return {
    myLocation,
    heading,
    otherLocations,
    isTracking,
    isConnected,
    permissionGranted,
    permissionStatus,
    requestPermissions,
    startLocationTracking,
    stopLocationTracking,
    refreshLocation
  };
}

// 하위 호환성
export default useLocation;
