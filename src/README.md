# GaGo App Source

Expo + React Native 위치 공유 앱 소스

## 구조

```
src/
├── services/
│   ├── database.ts   # SQLite 로컬 저장
│   ├── location.ts   # 위치 추적 (FG/BG)
│   ├── socket.ts     # WebSocket 통신
│   └── sync.ts       # 배치 동기화
├── hooks/
│   └── useLocation.ts
└── types/
    └── index.ts
```

## 위치 추적 흐름

```
[위치 변경 감지]
      │
      ▼
[5초마다 SQLite 저장] ──────────────────┐
      │                                  │
      ▼                                  ▼
[포그라운드]                      [백그라운드]
 3초마다 WebSocket 전송            30초 or 10m 이동시
      │                                  │
      └──────────┬───────────────────────┘
                 ▼
         [배치 동기화]
          미전송 → 서버
```

## 주요 서비스

### database.ts
- `initDatabase()` - DB 초기화
- `saveLocation()` - 위치 저장
- `getUnsyncedLocations()` - 미동기화 데이터 조회
- `markAsSynced()` - 동기화 완료 처리

### location.ts
- `requestPermissions()` - 권한 요청
- `startForegroundTracking()` - 포그라운드 추적 시작
- `startBackgroundTracking()` - 백그라운드 추적 시작
- `stopForegroundTracking()` / `stopBackgroundTracking()`

### socket.ts
- `connect(roomId, userId, nickname)` - 방 연결
- `disconnect()` - 연결 해제
- `sendLocation(lat, lng)` - 위치 전송
- `onLocationUpdate(callback)` - 다른 유저 위치 수신

### sync.ts
- `syncLocations()` - 미전송 데이터 서버 동기화
- `cleanupOldData()` - 오래된 동기화 완료 데이터 삭제

## 권한 (app.json)

- iOS: `NSLocationAlwaysAndWhenInUseUsageDescription`
- Android: `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`
