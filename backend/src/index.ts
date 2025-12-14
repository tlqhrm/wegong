/**
 * GaGo Backend - Cloudflare Worker 진입점
 *
 * 역할:
 * 1. HTTP 요청 라우팅
 * 2. WebSocket 요청을 Durable Object로 전달
 * 3. REST API 처리
 */

// LocationRoom 클래스를 export해야 Cloudflare가 DO로 인식함
// wrangler.toml의 class_name: "LocationRoom"과 일치해야 함
export { LocationRoom } from './durable-objects/LocationRoom';

// 환경 변수 타입 정의
// wrangler.toml의 bindings.name: "LOCATION_ROOM"과 일치해야 함
export interface Env {
  LOCATION_ROOM: DurableObjectNamespace;
}

export default {
  /**
   * 모든 HTTP 요청의 진입점
   * Cloudflare Worker가 요청을 받으면 이 함수 호출
   */
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS 헤더 - 브라우저에서 API 호출 허용
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    };

    // Preflight 요청 처리 (브라우저가 실제 요청 전에 보냄)
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      // ============================================
      // WebSocket 연결 요청 → Durable Object로 전달
      // ============================================
      // URL 예시: /ws/ABC123?userId=xxx&nickname=철수
      if (path.startsWith('/ws/')) {
        // URL에서 roomId 추출
        const roomId = path.split('/')[2];
        if (!roomId) {
          return new Response('Room ID required', { status: 400 });
        }

        // 1. roomId로 DO의 고유 ID 생성
        //    같은 roomId → 항상 같은 ID → 같은 DO 인스턴스
        const id = env.LOCATION_ROOM.idFromName(roomId);

        // 2. DO 인스턴스 가져오기 (없으면 새로 생성됨)
        const room = env.LOCATION_ROOM.get(id);

        // 3. 요청을 DO로 전달 → LocationRoom.fetch() 호출됨
        return room.fetch(request);
      }

      // ============================================
      // REST API: 배치 위치 업로드 (HeadlessTask에서 호출)
      // ============================================
      // 앱이 백그라운드/kill 상태에서 HTTP로 위치 전송
      if (path === '/api/locations' && request.method === 'POST') {
        const body = await request.json() as {
          roomId?: string;
          userId?: string;
          nickname?: string;
          locations?: { latitude: number; longitude: number; timestamp: number }[];
        };

        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('[API] 📍 HTTP 위치 수신');
        console.log(`[API] roomId: ${body.roomId}`);
        console.log(`[API] userId: ${body.userId}`);
        console.log(`[API] nickname: ${body.nickname}`);
        if (body.locations?.[0]) {
          console.log(`[API] 위치: ${body.locations[0].latitude.toFixed(6)}, ${body.locations[0].longitude.toFixed(6)}`);
        }
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

        if (!body.roomId || !body.userId || !body.locations?.length) {
          return new Response(JSON.stringify({ error: 'Missing required fields' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }

        // Durable Object로 전달하여 WebSocket 클라이언트들에게 브로드캐스트
        const id = env.LOCATION_ROOM.idFromName(body.roomId);
        const room = env.LOCATION_ROOM.get(id);

        // DO에 위치 업데이트 요청
        const updateRequest = new Request('http://internal/update-location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: body.userId,
            nickname: body.nickname || 'Anonymous',
            latitude: body.locations[0].latitude,
            longitude: body.locations[0].longitude,
            timestamp: body.locations[0].timestamp
          })
        });

        await room.fetch(updateRequest);

        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // ============================================
      // 헬스체크 엔드포인트
      // ============================================
      if (path === '/health') {
        return new Response(JSON.stringify({ status: 'ok' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      return new Response('Not Found', { status: 404, headers: corsHeaders });
    } catch (error) {
      console.error('Error:', error);
      return new Response('Internal Server Error', { status: 500, headers: corsHeaders });
    }
  }
};
