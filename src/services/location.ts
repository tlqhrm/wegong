import * as ExpoLocation from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import * as Notifications from 'expo-notifications';
import BackgroundGeolocation, {
  Location,
  Config,
  Subscription
} from 'react-native-background-geolocation';
import { Platform, AppState, AppStateStatus, PermissionsAndroid, Alert, Linking } from 'react-native';
import { saveLocation } from './database';
import { socketService } from './socket';
import { LOCATION, APP, API } from '../constants';

// 앱 상태 추적
let currentAppState: AppStateStatus = AppState.currentState;
AppState.addEventListener('change', (state) => {
  currentAppState = state;
  console.log(`📱 [AppState] 상태 변경: ${state}`);
});

const ROOM_INFO_KEY = 'current_room_info';

// 상태
let isConfigured = false;
let lastLocation: ExpoLocation.LocationObject | null = null;

// 이벤트 구독 (중복 방지)
let subscriptions: Subscription[] = [];

// 현재 추적 중인 방 정보
let currentRoomId: string | null = null;
let currentUserId: string | null = null;
let currentNickname: string | null = null;

// ============================================
// 방 정보 관리
// ============================================

export async function setCurrentRoom(roomId: string, userId: string, nickname: string): Promise<void> {
  currentRoomId = roomId;
  currentUserId = userId;
  currentNickname = nickname;

  // SecureStore에 저장 (앱 재시작시 복원용)
  const roomInfo = JSON.stringify({ roomId, userId, nickname });
  await SecureStore.setItemAsync(ROOM_INFO_KEY, roomInfo);

  // v5에서는 extras가 Config에 없음 - 메모리에만 저장

  console.log(`🔵 [Location] 방 정보 저장: ${roomId}, ${userId}, ${nickname}`);
}

export async function getCurrentRoom(): Promise<{ roomId: string | null; userId: string | null; nickname: string | null }> {
  if (currentRoomId && currentUserId) {
    return { roomId: currentRoomId, userId: currentUserId, nickname: currentNickname };
  }

  try {
    const stored = await SecureStore.getItemAsync(ROOM_INFO_KEY);
    if (stored) {
      const { roomId, userId, nickname } = JSON.parse(stored);
      currentRoomId = roomId;
      currentUserId = userId;
      currentNickname = nickname;
      return { roomId, userId, nickname };
    }
  } catch (error) {
    console.error('🔴 [Location] 방 정보 로드 실패:', error);
  }

  return { roomId: null, userId: null, nickname: null };
}

export async function clearCurrentRoom(): Promise<void> {
  currentRoomId = null;
  currentUserId = null;
  currentNickname = null;
  await SecureStore.deleteItemAsync(ROOM_INFO_KEY);
  // v5에서는 extras가 Config에 없음 - 메모리에서만 삭제
  console.log('🔵 [Location] 방 정보 삭제');
}

// ============================================
// HTTP 전송 (백그라운드/소켓 끊김시)
// ============================================

async function sendLocationViaHttp(latitude: number, longitude: number, timestamp: number): Promise<void> {
  if (!currentRoomId || !currentUserId) {
    return;
  }

  try {
    const response = await fetch(`${API.API_URL}/api/locations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: currentRoomId,
        userId: currentUserId,
        nickname: currentNickname,
        locations: [{ latitude, longitude, timestamp }]
      })
    });

    if (response.ok) {
      console.log('🟢 [Location] HTTP 전송 성공');
    } else {
      console.log(`🔴 [Location] HTTP 전송 실패: ${response.status}`);
    }
  } catch (error) {
    console.error('🔴 [Location] HTTP 전송 에러:', error);
  }
}

// ============================================
// 권한 관리
// ============================================

export interface PermissionStatus {
  location: boolean;
  motion: boolean;
  notification: boolean;
  allGranted: boolean;
}

export async function checkAllPermissions(): Promise<PermissionStatus> {
  console.log('🟣 [권한] checkAllPermissions 시작');

  // 1. 위치 권한 - BackgroundGeolocation 상태 확인 (더 정확함)
  let location = false;
  try {
    const bgGeoStatus = await BackgroundGeolocation.getProviderState();
    console.log(`🟣 [권한] BGGeo Provider 상태:`, JSON.stringify(bgGeoStatus));

    // iOS: always/whenInUse 체크, Android: enabled 체크
    if (Platform.OS === 'ios') {
      // status: 0=NotDetermined, 1=Restricted, 2=Denied, 3=AuthorizedAlways, 4=AuthorizedWhenInUse
      location = bgGeoStatus.status === 3; // AuthorizedAlways만 허용
      console.log(`🟣 [권한] iOS 위치 status: ${bgGeoStatus.status}, location: ${location}`);
    } else {
      location = bgGeoStatus.enabled && bgGeoStatus.status === 3;
    }
  } catch (e) {
    console.log('🟣 [권한] BGGeo 체크 실패, expo-location으로 대체');
    const { status: fg } = await ExpoLocation.getForegroundPermissionsAsync();
    const { status: bg } = await ExpoLocation.getBackgroundPermissionsAsync();
    location = fg === 'granted' && bg === 'granted';
    console.log(`🟣 [권한] expo-location: fg=${fg}, bg=${bg}, location=${location}`);
  }

  // 2. 신체활동 권한 (Android만)
  let motion = true;
  if (Platform.OS === 'android' && Platform.Version >= 29) {
    const motionResult = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION
    );
    motion = motionResult;
  }

  // 3. 알림 권한 (모든 플랫폼 필수)
  let notification = false;
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    notification = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    );
  } else if (Platform.OS === 'android') {
    notification = true; // Android 12 이하는 알림 권한 불필요
  } else if (Platform.OS === 'ios') {
    const { status } = await Notifications.getPermissionsAsync();
    notification = status === 'granted';
    console.log(`🟣 [권한] iOS 알림 status: ${status}`);
  }

  const allGranted = location && motion && notification;

  console.log(`🟣 [권한] 최종 체크: 위치=${location}, 신체활동=${motion}, 알림=${notification}, 전체=${allGranted}`);
  return { location, motion, notification, allGranted };
}

export async function requestAllPermissions(): Promise<PermissionStatus> {
  console.log('🟣 [권한] requestAllPermissions 시작');
  console.log(`🟣 [권한] Platform: ${Platform.OS}, Version: ${Platform.Version}`);

  try {
    // 0. iOS 위치 서비스 활성화 확인
    const locationServicesEnabled = await ExpoLocation.hasServicesEnabledAsync();
    console.log(`🟣 [권한] 위치 서비스 활성화: ${locationServicesEnabled}`);

    if (!locationServicesEnabled) {
      console.log('🔴 [권한] 위치 서비스가 꺼져있음! 설정 > 개인정보 보호 > 위치 서비스 켜야함');
      Alert.alert(
        '위치 서비스 꺼짐',
        '설정 > 개인정보 보호 및 보안 > 위치 서비스를 켜주세요.',
        [
          { text: '취소', style: 'cancel' },
          {
            text: '설정으로 이동',
            onPress: () => {
              // iOS: 위치 서비스 설정으로 직접 이동 시도
              if (Platform.OS === 'ios') {
                Linking.openURL('App-Prefs:Privacy&path=LOCATION').catch(() => {
                  // 실패시 일반 설정으로
                  Linking.openSettings();
                });
              } else {
                Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => {
                  Linking.openSettings();
                });
              }
            }
          },
        ]
      );
      return { location: false, motion: false, notification: false, allGranted: false };
    }

    // 1. 위치 권한 - Foreground
    console.log('🟣 [권한] 위치(foreground) 요청...');
    const fgResult = await ExpoLocation.requestForegroundPermissionsAsync();
    console.log(`🟣 [권한] 위치(foreground) 전체 결과:`, JSON.stringify(fgResult));
    const { status: fg, canAskAgain } = fgResult;
    console.log(`🟣 [권한] 위치(foreground) status: ${fg}, canAskAgain: ${canAskAgain}`);

    if (fg !== 'granted') {
      console.log('🟣 [권한] foreground 거부됨, 중단');
      if (!canAskAgain) {
        console.log('🔴 [권한] canAskAgain=false, 설정에서 직접 변경해야함');
      }
      return { location: false, motion: false, notification: false, allGranted: false };
    }

    // 2. 위치 권한 - Background (항상)
    console.log('🟣 [권한] 위치(background/항상) 요청...');
    const { status: bg } = await ExpoLocation.requestBackgroundPermissionsAsync();
    console.log(`🟣 [권한] 위치(background) 결과: ${bg}`);
    const location = bg === 'granted';

    // 3. 신체활동 권한 (Android만)
    let motion = true;
    if (Platform.OS === 'android' && Platform.Version >= 29) {
      console.log('🟣 [권한] 신체활동 요청...');
      const motionResult = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
        {
          title: '신체활동 권한',
          message: '배터리 절약을 위해 이동/정지 상태를 감지합니다.',
          buttonPositive: '허용',
          buttonNegative: '거부',
        }
      );
      motion = motionResult === PermissionsAndroid.RESULTS.GRANTED;
      console.log(`🟣 [권한] 신체활동 결과: ${motionResult}`);
    }

    // 4. 알림 권한 (필수)
    let notification = false;
    console.log('🟣 [권한] 알림 요청...');
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const notifResult = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      );
      notification = notifResult === PermissionsAndroid.RESULTS.GRANTED;
      console.log(`🟣 [권한] 알림 결과 (Android): ${notifResult}`);
    } else if (Platform.OS === 'android') {
      notification = true;
      console.log('🟣 [권한] Android 12 이하, 알림 권한 불필요');
    } else if (Platform.OS === 'ios') {
      console.log('🟣 [권한] iOS 알림 요청 시작...');
      const { status } = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      notification = status === 'granted';
      console.log(`🟣 [권한] iOS 알림 결과: ${status}`);
    }

    const allGranted = location && motion && notification;
    console.log(`🟣 [권한] 최종: 위치=${location}, 신체활동=${motion}, 알림=${notification}, 전체=${allGranted}`);
    return { location, motion, notification, allGranted };

  } catch (error) {
    console.error('🔴 [권한] 에러 발생:', error);
    return { location: false, motion: false, notification: false, allGranted: false };
  }
}

export function showPermissionDeniedAlert(status: PermissionStatus): void {
  const missing: string[] = [];
  if (!status.location) missing.push('위치');
  if (!status.motion) missing.push('신체활동');
  if (!status.notification) missing.push('알림');

  Alert.alert(
    '권한 필요',
    `다음 권한이 필요합니다: ${missing.join(', ')}\n\n설정에서 권한을 허용해주세요.`,
    [
      { text: '취소', style: 'cancel' },
      { text: '설정으로 이동', onPress: () => Linking.openSettings() },
    ]
  );
}

// 하위 호환성
export async function checkPermissions(): Promise<boolean> {
  const status = await checkAllPermissions();
  return status.allGranted;
}

export async function requestPermissions(): Promise<boolean> {
  const status = await requestAllPermissions();
  return status.allGranted;
}

// ============================================
// 위치 이벤트 핸들러
// ============================================

function handleLocationEvent(location: Location): void {
  const { latitude, longitude, accuracy } = location.coords;
  const timestamp = new Date(location.timestamp).getTime();

  // 상태 판별
  const isForeground = currentAppState === 'active';
  const stateEmoji = isForeground ? '🟢' : '🟡';
  const stateLabel = isForeground ? 'FG' : 'BG';

  console.log(`${stateEmoji} [${stateLabel}] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`${stateEmoji} [${stateLabel}] 위치: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`);
  console.log(`${stateEmoji} [${stateLabel}] 정확도: ${accuracy?.toFixed(0)}m`);
  console.log(`${stateEmoji} [${stateLabel}] 앱상태: ${currentAppState}`);
  console.log(`${stateEmoji} [${stateLabel}] 소켓: ${socketService.isConnected() ? '연결됨' : '끊김'}`);

  // 1. 메모리에 저장 (undefined -> null 변환)
  lastLocation = {
    coords: {
      latitude,
      longitude,
      altitude: location.coords.altitude ?? null,
      accuracy: location.coords.accuracy ?? null,
      altitudeAccuracy: location.coords.altitude_accuracy ?? null,
      heading: location.coords.heading ?? null,
      speed: location.coords.speed ?? null
    },
    timestamp
  };

  // 2. SQLite 저장
  saveLocation({ latitude, longitude, accuracy, timestamp })
    .then(() => console.log(`${stateEmoji} [${stateLabel}] SQLite 저장 ✓`))
    .catch(err => console.error(`🔴 [${stateLabel}] SQLite 저장 실패:`, err));

  // 3. 서버 전송 (소켓 또는 HTTP)
  if (socketService.isConnected()) {
    socketService.sendLocation(latitude, longitude);
    console.log(`${stateEmoji} [${stateLabel}] WebSocket 전송 ✓`);
  } else if (currentRoomId && currentUserId) {
    console.log(`${stateEmoji} [${stateLabel}] HTTP 전송 시도...`);
    sendLocationViaHttp(latitude, longitude, timestamp);
  } else {
    console.log(`🔴 [${stateLabel}] 전송 스킵 (방 정보 없음)`);
  }

  console.log(`${stateEmoji} [${stateLabel}] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
}

// ============================================
// BackgroundGeolocation 설정 및 시작
// ============================================

export async function startTracking(): Promise<void> {
  console.log('🔵 [Location] 추적 시작...');

  // 권한 체크 먼저
  const permissionStatus = await checkAllPermissions();
  if (!permissionStatus.location) {
    console.log('🔴 [Location] 위치 권한 없음, 추적 시작 불가');
    throw new Error('위치 권한이 필요합니다');
  }

  // 이미 설정된 경우에도 iOS 설정 업데이트 후 start 호출
  if (isConfigured) {
    // iOS 전용 설정 업데이트 (v4 flat 구조)
    if (Platform.OS === 'ios') {
      await BackgroundGeolocation.setConfig({
        pausesLocationUpdatesAutomatically: false,  // iOS가 자동으로 위치 업데이트 중단하는 것 방지
        activityType: BackgroundGeolocation.ACTIVITY_TYPE_OTHER_NAVIGATION,  // 네비게이션 앱 유형
        desiredAccuracy: BackgroundGeolocation.DESIRED_ACCURACY_NAVIGATION,  // 최고 정확도
      });
      console.log('🔵 [Location] iOS 설정 업데이트 완료');
    }
    const state = await BackgroundGeolocation.start();
    console.log(`🔵 [Location] 추적 재시작 (enabled: ${state.enabled})`);

    // iOS에서 강제로 이동 모드 전환 (정지 상태에서도 위치 업데이트 시작)
    if (Platform.OS === 'ios') {
      await BackgroundGeolocation.changePace(true);
      console.log('🔵 [Location] iOS: 이동 모드 강제 전환');
    }
    return;
  }

  try {
    // 기존 구독 정리
    subscriptions.forEach(sub => sub.remove());
    subscriptions = [];

    // ============================================
    // v4 API: flat 구조 설정
    // ============================================
    const config: Config = {
      // ========== 위치 정확도 ==========
      // DESIRED_ACCURACY_NAVIGATION: 최고 정확도 (GPS + 와이파이 + 셀룰러)
      // DESIRED_ACCURACY_HIGH: 높은 정확도 (10m 이내)
      // DESIRED_ACCURACY_MEDIUM: 중간 정확도 (100m 이내)
      // DESIRED_ACCURACY_LOW: 낮은 정확도 (1000m 이내)
      desiredAccuracy: BackgroundGeolocation.DESIRED_ACCURACY_NAVIGATION,

      // distanceFilter: 위치 업데이트 최소 거리 (미터)
      // 낮을수록 더 자주 업데이트, 배터리 소모 증가
      distanceFilter: 10,

      // ========== iOS 권한 설정 ==========
      // locationAuthorizationRequest: 'Always' | 'WhenInUse' | 'Any'
      // 'Always': 항상 허용 (백그라운드 필수)
      // 'WhenInUse': 앱 사용 중에만
      // 'Any': 둘 중 하나라도 허용되면 OK
      locationAuthorizationRequest: 'Always',

      // disableLocationAuthorizationAlert: true면 권한 거부시 시스템 알림 안띄움
      disableLocationAuthorizationAlert: false,

      // showsBackgroundLocationIndicator: iOS 상태바에 위치 사용 화살표 표시
      // true면 사용자가 백그라운드 위치 추적 인지 가능
      showsBackgroundLocationIndicator: true,

      // ========== 정지 상태 감지 ==========
      // stationaryRadius: 사용자가 정지 상태로 판단되는 반경 (미터)
      // 이 반경 안에서 움직이면 정지 상태로 간주
      stationaryRadius: 25,

      // stopTimeout: 정지 상태 판단 시간 (분)
      // 이 시간동안 움직임이 없으면 정지 모드로 전환
      stopTimeout: 5,

      // ========== iOS 전용 필수 설정 ==========
      // pausesLocationUpdatesAutomatically: iOS가 배터리 절약을 위해 자동으로 위치 업데이트 중단하는 기능
      // false로 해야 지속적인 위치 추적 가능
      pausesLocationUpdatesAutomatically: false,

      // activityType: iOS에게 앱 유형 힌트 제공
      // ACTIVITY_TYPE_OTHER: 기타
      // ACTIVITY_TYPE_AUTOMOTIVE_NAVIGATION: 자동차 네비게이션
      // ACTIVITY_TYPE_FITNESS: 운동/피트니스
      // ACTIVITY_TYPE_OTHER_NAVIGATION: 기타 네비게이션 (도보/자전거 등)
      activityType: BackgroundGeolocation.ACTIVITY_TYPE_OTHER_NAVIGATION,

      // ========== Android vs iOS 플랫폼별 설정 ==========
      ...(Platform.OS === 'android' ? {
        // heartbeatInterval: 정지 상태에서 주기적으로 위치 확인 (초)
        // iOS에서는 사용 금지 (배터리 문제 발생)
        heartbeatInterval: 60,

        // preventSuspend: Android에서 백그라운드 앱 일시중지 방지
        // iOS에서는 사용 금지 (배터리 문제 발생)
        preventSuspend: true,
      } : {}),

      // ========== 앱 라이프사이클 설정 ==========
      // stopOnTerminate: 앱 종료시 위치 추적 중단 여부
      // false면 앱 종료 후에도 계속 추적 (Android만)
      stopOnTerminate: false,

      // startOnBoot: 기기 재부팅 후 자동으로 위치 추적 시작 (Android만)
      startOnBoot: true,

      // enableHeadless: Android에서 앱이 종료되어도 HeadlessTask로 위치 처리
      enableHeadless: Platform.OS === 'android',

      // ========== Android 포그라운드 서비스 ==========
      ...(Platform.OS === 'android' && {
        // foregroundService: Android 8.0+ 백그라운드 제한 우회
        // true면 알림 표시하면서 위치 추적 지속
        foregroundService: true,

        // notification: 포그라운드 서비스 알림 설정
        notification: {
          title: APP.NAME,                    // 알림 제목
          text: '위치를 공유하고 있습니다',      // 알림 내용
          color: '#4A90D9',                   // 알림 색상
          channelName: '위치 공유',            // 알림 채널 이름
          sticky: true,                       // 스와이프로 제거 불가
          priority: 1                         // 알림 우선순위 (0: 기본, 1: 높음)
        },
      }),

      // ========== 디버그 설정 ==========
      // debug: true면 위치 업데이트시 사운드/진동 알림
      debug: __DEV__,

      // logLevel: 로그 상세도
      // LOG_LEVEL_OFF (0), LOG_LEVEL_ERROR (1), LOG_LEVEL_WARNING (2),
      // LOG_LEVEL_INFO (3), LOG_LEVEL_DEBUG (4), LOG_LEVEL_VERBOSE (5)
      logLevel: __DEV__ ? BackgroundGeolocation.LOG_LEVEL_VERBOSE : BackgroundGeolocation.LOG_LEVEL_OFF,
    };

    // 이벤트 리스너 등록
    subscriptions.push(
      BackgroundGeolocation.onLocation(handleLocationEvent, (error) => {
        // 404: Location unknown (GPS 신호 없음), 408: Timeout
        // 시뮬레이터나 GPS 수신 불가 환경에서 자주 발생
        if (error !== 404 && error !== 408) {
          console.error('🔴 [Location] 위치 에러:', error);
        }
      })
    );

    subscriptions.push(
      BackgroundGeolocation.onMotionChange((event) => {
        console.log(`🔵 [Location] 모션: ${event.isMoving ? '이동 중' : '정지'}`);
      })
    );

    subscriptions.push(
      BackgroundGeolocation.onHeartbeat((event) => {
        console.log('💓 [Location] Heartbeat');
        if (event.location) {
          handleLocationEvent(event.location);
        }
      })
    );

    subscriptions.push(
      BackgroundGeolocation.onProviderChange((event) => {
        console.log(`🔵 [Location] Provider: enabled=${event.enabled}, gps=${event.gps}`);
      })
    );

    // ready() 호출 (최초 1회만)
    const state = await BackgroundGeolocation.ready(config);
    console.log(`🔵 [Location] ready 완료: enabled=${state.enabled}, trackingMode=${state.trackingMode}`);

    isConfigured = true;

    // 추적 시작
    if (!state.enabled) {
      await BackgroundGeolocation.start();
      console.log('🔵 [Location] start() 호출');
    }

    // iOS에서 즉시 위치 추적 시작을 위해 이동 모드로 강제 전환
    if (Platform.OS === 'ios') {
      console.log('🔵 [Location] iOS: 이동 모드로 강제 전환');
      await BackgroundGeolocation.changePace(true);
    }

    // 즉시 현재 위치 가져오기
    try {
      console.log('🔵 [Location] 현재 위치 요청 중...');
      const location = await BackgroundGeolocation.getCurrentPosition({
        samples: 3,
        timeout: 30,
        desiredAccuracy: 50
      });
      handleLocationEvent(location);
    } catch (e) {
      console.log('🟡 [Location] 초기 위치 가져오기 실패 (계속 진행):', e);
    }

  } catch (error) {
    console.error('🔴 [Location] 추적 시작 실패:', error);
    throw error;
  }
}

export async function stopTracking(): Promise<void> {
  console.log('🔵 [Location] 추적 중지...');

  try {
    await BackgroundGeolocation.stop();
    console.log('🔵 [Location] 추적 중지 완료');
  } catch (error) {
    console.error('🔴 [Location] 추적 중지 실패:', error);
  }
}

// ============================================
// 유틸리티
// ============================================

export function getLastLocation(): ExpoLocation.LocationObject | null {
  return lastLocation;
}

export async function getCurrentLocation(): Promise<ExpoLocation.LocationObject | null> {
  try {
    const location = await BackgroundGeolocation.getCurrentPosition({
      samples: 1,
      timeout: 30
    });

    lastLocation = {
      coords: {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        altitude: location.coords.altitude ?? null,
        accuracy: location.coords.accuracy ?? null,
        altitudeAccuracy: location.coords.altitude_accuracy ?? null,
        heading: location.coords.heading ?? null,
        speed: location.coords.speed ?? null
      },
      timestamp: new Date(location.timestamp).getTime()
    };

    return lastLocation;
  } catch (error) {
    console.error('🔴 [Location] getCurrentLocation 실패:', error);
    return null;
  }
}

// 하위 호환성 (기존 코드에서 사용)
export const startForegroundTracking = startTracking;
export const stopForegroundTracking = stopTracking;
export const startBackgroundTracking = async () => { /* startTracking에 통합 */ };
export const stopBackgroundTracking = stopTracking;
