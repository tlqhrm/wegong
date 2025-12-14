# GaGo Web

위치 공유 링크용 웹페이지

## 용도

- 공유 링크 클릭 → 웹에서 위치 확인
- 공유한 사람의 실시간 위치만 표시
- 앱 설치 유도 배너

## URL 형식

```
https://gago.pages.dev?room={roomId}&user={userId}
```

| 파라미터 | 설명 |
|---------|------|
| room | 방 코드 (필수) |
| user | 특정 사용자 ID (선택, 없으면 첫번째 사용자) |

## 배포

```bash
# Cloudflare Pages
npx wrangler pages deploy web --project-name=gago
```

## 설정 필요

1. `index.html`에서 `YOUR_CLIENT_ID` → 네이버 지도 Client ID
2. `WS_URL` → 실제 Worker URL
3. 앱 스토어 URL 수정

## 기능

- 실시간 위치 표시 (WebSocket)
- 자동 재연결
- 앱 딥링크 (`gago://room/{roomId}`)
- 앱 미설치시 스토어 이동
