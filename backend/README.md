# WeGong Backend

Cloudflare Workers + Durable Objects 기반 실시간 위치 공유 서버

## 실행

```bash
npm run dev      # 로컬 개발
npm run deploy   # 배포
```

## API

### WebSocket
```
ws://localhost:8787/ws/{roomId}?userId={userId}&nickname={nickname}
```

**수신 메시지**
```json
{ "type": "locations", "locations": [{ "userId", "nickname", "latitude", "longitude", "timestamp" }] }
{ "type": "join", "userId", "nickname" }
{ "type": "leave", "userId", "nickname" }
```

**송신 메시지**
```json
{ "type": "location", "latitude": 37.5, "longitude": 127.0, "timestamp": 1234567890 }
```

### REST API
```
POST /api/locations  - 배치 위치 업로드
GET  /health         - 헬스체크
```

---

## 아키텍처 상세

### 전체 구조

```
클라이언트 A ──┐                    ┌── 클라이언트 A
              │    WebSocket       │
클라이언트 B ──┼──→ [Worker] ──→ [Durable Object] ──→ 클라이언트 B
              │                    │
클라이언트 C ──┘                    └── 클라이언트 C
```

### Cloudflare Workers

일반 서버리스 함수. HTTP 요청 처리.

```typescript
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // 모든 HTTP 요청이 여기로 들어옴
  }
}
```

**한계**: Stateless (상태 없음) → WebSocket 연결 유지 불가

### Durable Objects (DO)

**상태를 유지하는 싱글톤 객체**. Worker의 한계 해결.

```
"ABC123" 방 → LocationRoom 인스턴스 1개 (전 세계에서 단 1개)
"XYZ789" 방 → LocationRoom 인스턴스 1개 (별도)
```

- **같은 이름 = 같은 인스턴스**로 라우팅
- 메모리에 상태 유지 (세션, 위치 정보)
- WebSocket 연결 관리 가능

| Worker | Durable Object |
|--------|----------------|
| Stateless | **Stateful** |
| 요청마다 새 인스턴스 | **같은 이름 = 같은 인스턴스** |
| WebSocket 불가 | **WebSocket 가능** |

---

## WebSocket 흐름

### 1. 연결 수립

```
클라이언트                    Worker                 Durable Object
    │                          │                          │
    │──GET /ws/ABC123 ────────→│                          │
    │  (Upgrade: websocket)    │                          │
    │                          │──idFromName("ABC123")───→│
    │                          │←─────── DO 인스턴스 ─────│
    │                          │──fetch(request) ────────→│
    │                          │                          │
    │                          │    WebSocketPair 생성     │
    │                          │    [client] ←──→ [server] │
    │                          │                          │
    │←─── 101 Switching ───────│←─── client 반환 ─────────│
    │     (WebSocket 연결됨)    │     server는 DO가 보관    │
```

### 2. Worker → DO 라우팅

```typescript
// index.ts
const id = env.LOCATION_ROOM.idFromName(roomId);  // "ABC123" → 고유 ID
const room = env.LOCATION_ROOM.get(id);           // DO 인스턴스 가져오기
return room.fetch(request);                        // DO로 요청 전달
```

### 3. DO에서 WebSocket 처리

```typescript
// LocationRoom.ts
private handleWebSocket(request: Request, url: URL): Response {
  // 1. WebSocket 쌍 생성 (Cloudflare 특수 API)
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  //     ↑ 클라이언트에게 반환    ↑ DO가 보관

  // 2. DO가 server 소켓 관리 시작
  this.state.acceptWebSocket(server);

  // 3. 세션 저장 (메모리에 유지!)
  this.sessions.set(server, { socket: server, userId, nickname });

  // 4. client 소켓 반환
  return new Response(null, { status: 101, webSocket: client });
}
```

### 4. 메시지 수신 (클라이언트 → 서버)

```typescript
// Cloudflare가 자동 호출하는 콜백
async webSocketMessage(ws: WebSocket, message: string): Promise<void> {
  const session = this.sessions.get(ws);
  const data = JSON.parse(message);

  // 위치 업데이트
  session.location = { latitude: data.latitude, longitude: data.longitude };

  // 모든 사용자에게 브로드캐스트
  this.broadcastLocations();
}
```

### 5. 브로드캐스트 (서버 → 모든 클라이언트)

```typescript
private broadcast(message: unknown, exclude?: WebSocket): void {
  const data = JSON.stringify(message);
  for (const [socket] of this.sessions) {
    if (socket !== exclude) {
      socket.send(data);
    }
  }
}
```

---

## 데이터 흐름 예시

```
[사용자 A 위치 전송]
        │
        ▼
┌─────────────────────────────────────────────┐
│           Durable Object (ABC123 방)         │
│                                             │
│  sessions = Map {                           │
│    socketA → { id: "A", loc: {37.5, 127} }  │
│    socketB → { id: "B", loc: {37.6, 126} }  │
│  }                                          │
│                                             │
│  webSocketMessage() 호출                     │
│    → sessionA.location 업데이트              │
│    → broadcastLocations()                   │
│       → socketA.send([A위치, B위치])         │
│       → socketB.send([A위치, B위치])         │
└─────────────────────────────────────────────┘
```

---

## 테스트

```bash
# 1. 로컬 실행
npm run dev

# 2. WebSocket 테스트 (wscat 설치: npm i -g wscat)
wscat -c "ws://localhost:8787/ws/TEST123?userId=user1&nickname=철수"

# 3. 다른 터미널에서 연결
wscat -c "ws://localhost:8787/ws/TEST123?userId=user2&nickname=영희"

# 4. 위치 전송
{"type":"location","latitude":37.5,"longitude":127.0}
```

---

## 설정 파일

### wrangler.toml

```toml
name = "wegong-worker"
main = "src/index.ts"

[durable_objects]
bindings = [
  { name = "LOCATION_ROOM", class_name = "LocationRoom" }
]

[[migrations]]
tag = "v1"
new_classes = ["LocationRoom"]
```
