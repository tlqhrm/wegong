/**
 * LocationRoom - Durable Object
 *
 * 역할:
 * 1. 방별 WebSocket 연결 관리
 * 2. 사용자 위치 정보 저장 (메모리)
 * 3. 실시간 위치 브로드캐스트
 *
 * 특징:
 * - 같은 roomId → 전 세계에서 단 하나의 인스턴스
 * - Stateful: 메모리에 세션 정보 유지
 * - WebSocket 연결 유지 가능
 */

// 사용자 위치 정보 타입
interface UserLocation {
  userId: string;
  nickname: string;
  latitude: number;
  longitude: number;
  timestamp: number;
}

// WebSocket 세션 정보 타입
interface UserSession {
  socket: WebSocket;      // 클라이언트와 연결된 소켓
  userId: string;
  nickname: string;
  location?: UserLocation; // 마지막 위치 (없을 수 있음)
}

export class LocationRoom {
  // ============================================
  // 상태 (메모리에 유지됨)
  // ============================================

  // 연결된 모든 사용자 세션
  // key: WebSocket 객체, value: 세션 정보
  private sessions: Map<WebSocket, UserSession> = new Map();

  // HTTP로 전송된 위치 (앱 kill 상태에서 HeadlessTask가 전송)
  // key: userId, value: 위치 정보
  private httpLocations: Map<string, UserLocation> = new Map();

  // Cloudflare가 제공하는 DO 상태 관리 객체
  private state: DurableObjectState;

  /**
   * DO 생성시 호출 (방에 첫 연결이 들어올 때)
   */
  constructor(state: DurableObjectState) {
    this.state = state;
  }

  // ============================================
  // HTTP 요청 처리 (Worker에서 room.fetch() 호출시)
  // ============================================

  /**
   * Worker가 전달한 요청 처리
   * WebSocket 업그레이드 또는 HTTP 위치 업데이트 처리
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // WebSocket 업그레이드 요청인지 확인
    // 클라이언트가 "Upgrade: websocket" 헤더를 보냄
    if (request.headers.get('Upgrade') === 'websocket') {
      return this.handleWebSocket(request, url);
    }

    // HTTP 위치 업데이트 요청 (HeadlessTask에서 전송)
    if (url.pathname === '/update-location' && request.method === 'POST') {
      return this.handleHttpLocationUpdate(request);
    }

    return new Response('Expected WebSocket', { status: 400 });
  }

  /**
   * HTTP로 받은 위치 업데이트 처리 (앱 kill 상태에서 전송)
   */
  private async handleHttpLocationUpdate(request: Request): Promise<Response> {
    try {
      const data = await request.json() as {
        userId: string;
        nickname: string;
        latitude: number;
        longitude: number;
        timestamp: number;
      };

      console.log('[Room] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log('[Room] 📍 HTTP 위치 수신 → DO 처리');
      console.log(`[Room] nickname: ${data.nickname}`);
      console.log(`[Room] userId: ${data.userId}`);
      console.log(`[Room] 위치: ${data.latitude.toFixed(6)}, ${data.longitude.toFixed(6)}`);
      console.log(`[Room] 접속자 수: ${this.sessions.size}`);
      console.log('[Room] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

      // 해당 유저의 위치 정보 생성
      const location: UserLocation = {
        userId: data.userId,
        nickname: data.nickname,
        latitude: data.latitude,
        longitude: data.longitude,
        timestamp: data.timestamp
      };

      // 기존 WebSocket 세션 찾기 (없을 수 있음 - 앱 kill 상태이므로)
      let sessionFound = false;
      for (const session of this.sessions.values()) {
        if (session.userId === data.userId) {
          session.location = location;
          sessionFound = true;
          break;
        }
      }

      // 세션이 없어도 위치는 브로드캐스트 (다른 클라이언트들에게 표시)
      // 임시로 httpLocations에 저장
      if (!sessionFound) {
        this.httpLocations.set(data.userId, location);
      }

      // 모든 연결된 클라이언트에게 브로드캐스트
      this.broadcastLocations();

      return new Response(JSON.stringify({ success: true }), {
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (error) {
      console.error('[Room] HTTP 위치 업데이트 에러:', error);
      return new Response(JSON.stringify({ error: 'Failed to update location' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  // ============================================
  // WebSocket 연결 처리
  // ============================================

  /**
   * 새 WebSocket 연결 수립
   */
  private handleWebSocket(request: Request, url: URL): Response {
    // URL 쿼리에서 사용자 정보 추출
    // ws://host/ws/ROOM?userId=xxx&nickname=xxx
    const userId = url.searchParams.get('userId') || `user_${Date.now()}`;
    const nickname = url.searchParams.get('nickname') || 'Anonymous';

    // ============================================
    // WebSocketPair: Cloudflare 특수 API
    // ============================================
    // 서로 연결된 소켓 쌍 생성
    // client ←──→ server (내부적으로 연결됨)
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    // client: 클라이언트에게 반환할 소켓
    // server: DO가 보관하고 관리할 소켓

    // ============================================
    // acceptWebSocket: 핵심!
    // ============================================
    // "이 소켓의 이벤트를 내가 처리하겠다" 선언
    // 이후 메시지 수신시 webSocketMessage() 자동 호출
    // 연결 종료시 webSocketClose() 자동 호출
    this.state.acceptWebSocket(server);

    // 세션 저장 (메모리에 유지)
    const session: UserSession = {
      socket: server,
      userId,
      nickname
    };
    this.sessions.set(server, session);

    console.log(`[Room] User joined: ${nickname} (${userId})`);

    // 새 사용자에게 현재 접속자들의 위치 전송
    this.sendCurrentLocations(server);

    // 기존 사용자들에게 새 사용자 입장 알림
    // exclude: server → 자기 자신에게는 안 보냄
    this.broadcast({
      type: 'join',
      userId,
      nickname
    }, server);

    // ============================================
    // 101 Switching Protocols 응답
    // ============================================
    // client 소켓을 응답에 포함 → 클라이언트가 이걸로 통신
    return new Response(null, {
      status: 101,
      webSocket: client
    });
  }

  // ============================================
  // WebSocket 이벤트 핸들러 (Cloudflare가 자동 호출)
  // ============================================
  // 메서드 이름 고정! 바꾸면 안 됨

  /**
   * 클라이언트가 메시지를 보내면 호출됨
   * @param ws 메시지를 보낸 클라이언트의 소켓
   * @param message 받은 메시지 (JSON 문자열)
   */
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    // 어떤 사용자가 보냈는지 확인
    const session = this.sessions.get(ws);
    if (!session) return;

    try {
      const data = JSON.parse(message as string);

      // ping 메시지 처리 (keep-alive)
      if (data.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }));
        return;
      }

      // 위치 업데이트 메시지인 경우
      // { type: "location", latitude: 37.5, longitude: 127.0 }
      if (data.type === 'location' || data.latitude !== undefined) {
        console.log('[Room] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('[Room] 🔌 WebSocket 위치 수신');
        console.log(`[Room] nickname: ${session.nickname}`);
        console.log(`[Room] userId: ${session.userId}`);
        console.log(`[Room] 위치: ${data.latitude.toFixed(6)}, ${data.longitude.toFixed(6)}`);
        console.log(`[Room] 접속자 수: ${this.sessions.size}`);
        console.log('[Room] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

        // 세션에 위치 정보 저장
        session.location = {
          userId: session.userId,
          nickname: session.nickname,
          latitude: data.latitude,
          longitude: data.longitude,
          timestamp: data.timestamp || Date.now()
        };

        // 모든 사용자에게 전체 위치 목록 브로드캐스트
        this.broadcastLocations();
      }
    } catch (error) {
      console.error('[Room] Message parse error:', error);
    }
  }

  /**
   * 클라이언트 연결이 끊기면 호출됨
   */
  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    const session = this.sessions.get(ws);
    if (session) {
      console.log(`[Room] User left: ${session.nickname} (${session.userId})`);

      // 다른 사용자들에게 퇴장 알림
      this.broadcast({
        type: 'leave',
        userId: session.userId,
        nickname: session.nickname
      }, ws);

      // 세션 제거
      this.sessions.delete(ws);

      // 남은 사용자들에게 갱신된 위치 목록 전송
      this.broadcastLocations();
    }
  }

  /**
   * WebSocket 에러 발생시 호출됨
   */
  async webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    console.error('[Room] WebSocket error:', error);
    this.sessions.delete(ws);
  }

  // ============================================
  // 헬퍼 메서드
  // ============================================

  /**
   * 특정 소켓에 현재 모든 위치 전송
   * (새 사용자 입장시 사용)
   */
  private sendCurrentLocations(socket: WebSocket): void {
    const locations = this.getAllLocations();
    this.send(socket, {
      type: 'locations',
      locations
    });
  }

  /**
   * 모든 사용자에게 전체 위치 목록 브로드캐스트
   */
  private broadcastLocations(): void {
    const locations = this.getAllLocations();
    this.broadcast({
      type: 'locations',
      locations
    });
  }

  /**
   * 현재 접속자들의 위치 목록 반환
   * WebSocket 세션 + HTTP로 전송된 위치 포함
   */
  private getAllLocations(): UserLocation[] {
    const locationMap = new Map<string, UserLocation>();

    // HTTP로 전송된 위치 먼저 추가
    for (const [userId, location] of this.httpLocations) {
      locationMap.set(userId, location);
    }

    // WebSocket 세션의 위치로 덮어쓰기 (더 최신)
    for (const session of this.sessions.values()) {
      if (session.location) {
        locationMap.set(session.userId, session.location);
      }
    }

    return Array.from(locationMap.values());
  }

  /**
   * 모든 접속자에게 메시지 전송
   * @param message 전송할 데이터
   * @param exclude 제외할 소켓 (보통 메시지 보낸 사람)
   */
  private broadcast(message: unknown, exclude?: WebSocket): void {
    const data = JSON.stringify(message);
    for (const [socket] of this.sessions) {
      // 제외 대상이 아니고, 연결이 열려있으면 전송
      if (socket !== exclude && socket.readyState === WebSocket.READY_STATE_OPEN) {
        socket.send(data);
      }
    }
  }

  /**
   * 특정 소켓에 메시지 전송
   */
  private send(socket: WebSocket, message: unknown): void {
    if (socket.readyState === WebSocket.READY_STATE_OPEN) {
      socket.send(JSON.stringify(message));
    }
  }
}
