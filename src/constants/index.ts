/**
 * 앱 전역 상수
 */

// ============================================
// API 설정
// ============================================
// 프로덕션 Cloudflare Worker
const PROD_HOST = 'wegong-worker.wjstls123.workers.dev';
// 개발 시 맥 IP 주소 (폰에서 localhost 접근 불가)
const DEV_HOST = '192.168.219.103:8787';

// 개발 중에도 원격 서버 사용 (로그 확인용)
const USE_REMOTE = false;

export const API = {
  WS_URL: process.env.EXPO_PUBLIC_WS_URL || (USE_REMOTE || !__DEV__ ? `wss://${PROD_HOST}` : `ws://${DEV_HOST}`),
  API_URL: process.env.EXPO_PUBLIC_API_URL || (USE_REMOTE || !__DEV__ ? `https://${PROD_HOST}` : `http://${DEV_HOST}`),
} as const;

// ============================================
// 네이버 지도
// ============================================
export const NAVER_MAP = {
  CLIENT_ID: 'q99cihrnuy',
} as const;

// ============================================
// 위치 추적 설정
// ============================================
export const LOCATION = {
  // 포그라운드: 소켓 전송 주기 (ms)
  FOREGROUND_INTERVAL: 3000,

  // 백그라운드: 최소 전송 주기 (ms)
  BACKGROUND_MIN_INTERVAL: 30000,

  // 백그라운드: 최소 이동 거리 (m)
  BACKGROUND_MIN_DISTANCE: 10,

  // 로컬 저장 주기 (ms)
  LOCAL_SAVE_INTERVAL: 5000,

  // 배치 동기화: 한 번에 전송할 최대 개수
  BATCH_SYNC_LIMIT: 100,
} as const;

// ============================================
// 앱 정보
// ============================================
export const APP = {
  NAME: '위공',
  SCHEME: 'wegong',
  BUNDLE_ID: 'com.wegong.app',
  VERSION: '1.0.0',
} as const;

// ============================================
// 스토어 URL
// ============================================
export const STORE = {
  IOS: 'https://apps.apple.com/app/wegong/id000000000',
  ANDROID: 'https://play.google.com/store/apps/details?id=com.wegong.app',
} as const;

// ============================================
// 태스크 이름
// ============================================
export const TASK = {
  BACKGROUND_LOCATION: 'background-location-task',
} as const;

// ============================================
// 데이터베이스
// ============================================
export const DATABASE = {
  NAME: 'wegong.db',
} as const;
