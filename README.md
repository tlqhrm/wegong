# 위공 (WeGong)

실시간 위치 공유 앱

## 구조

```
wegong/
├── app/          # 화면 (expo-router)
├── src/          # 앱 로직
├── backend/      # Cloudflare Worker (API + WebSocket)
└── web/          # 공유 링크용 웹페이지
```

## 실행

```bash
# 앱
npm start

# 백엔드 (로컬)
npm run backend:dev

# 백엔드 (배포)
npm run backend:deploy

# 웹 (배포)
npm run web:deploy
```

## 핵심 기능

| 기능 | 구현 |
|------|------|
| 포그라운드 위치 | 3초마다 WebSocket 전송 |
| 백그라운드 위치 | 30초 또는 10m 이동시 전송 |
| 로컬 저장 | 5초마다 SQLite 저장 |
| 배치 동기화 | 미전송 데이터 서버 업로드 |
| 웹 공유 | 링크로 실시간 위치 확인 |

## 공유 플로우

```
[앱에서 공유] → [웹 링크 전송] → [웹에서 위치 확인] → [앱 설치 유도]
```

## 환경 변수

```bash
EXPO_PUBLIC_WS_URL=wss://your-worker.workers.dev
EXPO_PUBLIC_API_URL=https://your-worker.workers.dev
```

## 설정 필요

- 네이버 지도 API 키 (NCP 발급)
- Cloudflare 계정 (Workers, Pages)
