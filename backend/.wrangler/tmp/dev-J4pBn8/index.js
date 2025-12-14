var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/durable-objects/LocationRoom.ts
var LocationRoom = class {
  static {
    __name(this, "LocationRoom");
  }
  // ============================================
  // 상태 (메모리에 유지됨)
  // ============================================
  // 연결된 모든 사용자 세션
  // key: WebSocket 객체, value: 세션 정보
  sessions = /* @__PURE__ */ new Map();
  // HTTP로 전송된 위치 (앱 kill 상태에서 HeadlessTask가 전송)
  // key: userId, value: 위치 정보
  httpLocations = /* @__PURE__ */ new Map();
  // Cloudflare가 제공하는 DO 상태 관리 객체
  state;
  /**
   * DO 생성시 호출 (방에 첫 연결이 들어올 때)
   */
  constructor(state) {
    this.state = state;
  }
  // ============================================
  // HTTP 요청 처리 (Worker에서 room.fetch() 호출시)
  // ============================================
  /**
   * Worker가 전달한 요청 처리
   * WebSocket 업그레이드 또는 HTTP 위치 업데이트 처리
   */
  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get("Upgrade") === "websocket") {
      return this.handleWebSocket(request, url);
    }
    if (url.pathname === "/update-location" && request.method === "POST") {
      return this.handleHttpLocationUpdate(request);
    }
    return new Response("Expected WebSocket", { status: 400 });
  }
  /**
   * HTTP로 받은 위치 업데이트 처리 (앱 kill 상태에서 전송)
   */
  async handleHttpLocationUpdate(request) {
    try {
      const data = await request.json();
      console.log("[Room] \u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501");
      console.log("[Room] \u{1F4CD} HTTP \uC704\uCE58 \uC218\uC2E0 \u2192 DO \uCC98\uB9AC");
      console.log(`[Room] nickname: ${data.nickname}`);
      console.log(`[Room] userId: ${data.userId}`);
      console.log(`[Room] \uC704\uCE58: ${data.latitude.toFixed(6)}, ${data.longitude.toFixed(6)}`);
      console.log(`[Room] \uC811\uC18D\uC790 \uC218: ${this.sessions.size}`);
      console.log("[Room] \u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501");
      const location = {
        userId: data.userId,
        nickname: data.nickname,
        latitude: data.latitude,
        longitude: data.longitude,
        timestamp: data.timestamp
      };
      let sessionFound = false;
      for (const session of this.sessions.values()) {
        if (session.userId === data.userId) {
          session.location = location;
          sessionFound = true;
          break;
        }
      }
      if (!sessionFound) {
        this.httpLocations.set(data.userId, location);
      }
      this.broadcastLocations();
      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json" }
      });
    } catch (error) {
      console.error("[Room] HTTP \uC704\uCE58 \uC5C5\uB370\uC774\uD2B8 \uC5D0\uB7EC:", error);
      return new Response(JSON.stringify({ error: "Failed to update location" }), {
        status: 500,
        headers: { "Content-Type": "application/json" }
      });
    }
  }
  // ============================================
  // WebSocket 연결 처리
  // ============================================
  /**
   * 새 WebSocket 연결 수립
   */
  handleWebSocket(request, url) {
    const userId = url.searchParams.get("userId") || `user_${Date.now()}`;
    const nickname = url.searchParams.get("nickname") || "Anonymous";
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    const session = {
      socket: server,
      userId,
      nickname
    };
    this.sessions.set(server, session);
    console.log(`[Room] User joined: ${nickname} (${userId})`);
    this.sendCurrentLocations(server);
    this.broadcast({
      type: "join",
      userId,
      nickname
    }, server);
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
  async webSocketMessage(ws, message) {
    const session = this.sessions.get(ws);
    if (!session) return;
    try {
      const data = JSON.parse(message);
      if (data.type === "ping") {
        ws.send(JSON.stringify({ type: "pong" }));
        return;
      }
      if (data.type === "location" || data.latitude !== void 0) {
        console.log("[Room] \u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501");
        console.log("[Room] \u{1F50C} WebSocket \uC704\uCE58 \uC218\uC2E0");
        console.log(`[Room] nickname: ${session.nickname}`);
        console.log(`[Room] userId: ${session.userId}`);
        console.log(`[Room] \uC704\uCE58: ${data.latitude.toFixed(6)}, ${data.longitude.toFixed(6)}`);
        console.log(`[Room] \uC811\uC18D\uC790 \uC218: ${this.sessions.size}`);
        console.log("[Room] \u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501");
        session.location = {
          userId: session.userId,
          nickname: session.nickname,
          latitude: data.latitude,
          longitude: data.longitude,
          timestamp: data.timestamp || Date.now()
        };
        this.broadcastLocations();
      }
    } catch (error) {
      console.error("[Room] Message parse error:", error);
    }
  }
  /**
   * 클라이언트 연결이 끊기면 호출됨
   */
  async webSocketClose(ws, code, reason) {
    const session = this.sessions.get(ws);
    if (session) {
      console.log(`[Room] User left: ${session.nickname} (${session.userId})`);
      this.broadcast({
        type: "leave",
        userId: session.userId,
        nickname: session.nickname
      }, ws);
      this.sessions.delete(ws);
      this.broadcastLocations();
    }
  }
  /**
   * WebSocket 에러 발생시 호출됨
   */
  async webSocketError(ws, error) {
    console.error("[Room] WebSocket error:", error);
    this.sessions.delete(ws);
  }
  // ============================================
  // 헬퍼 메서드
  // ============================================
  /**
   * 특정 소켓에 현재 모든 위치 전송
   * (새 사용자 입장시 사용)
   */
  sendCurrentLocations(socket) {
    const locations = this.getAllLocations();
    this.send(socket, {
      type: "locations",
      locations
    });
  }
  /**
   * 모든 사용자에게 전체 위치 목록 브로드캐스트
   */
  broadcastLocations() {
    const locations = this.getAllLocations();
    this.broadcast({
      type: "locations",
      locations
    });
  }
  /**
   * 현재 접속자들의 위치 목록 반환
   * WebSocket 세션 + HTTP로 전송된 위치 포함
   */
  getAllLocations() {
    const locationMap = /* @__PURE__ */ new Map();
    for (const [userId, location] of this.httpLocations) {
      locationMap.set(userId, location);
    }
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
  broadcast(message, exclude) {
    const data = JSON.stringify(message);
    for (const [socket] of this.sessions) {
      if (socket !== exclude && socket.readyState === WebSocket.READY_STATE_OPEN) {
        socket.send(data);
      }
    }
  }
  /**
   * 특정 소켓에 메시지 전송
   */
  send(socket, message) {
    if (socket.readyState === WebSocket.READY_STATE_OPEN) {
      socket.send(JSON.stringify(message));
    }
  }
};

// src/index.ts
var src_default = {
  /**
   * 모든 HTTP 요청의 진입점
   * Cloudflare Worker가 요청을 받으면 이 함수 호출
   */
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }
    try {
      if (path.startsWith("/ws/")) {
        const roomId = path.split("/")[2];
        if (!roomId) {
          return new Response("Room ID required", { status: 400 });
        }
        const id = env.LOCATION_ROOM.idFromName(roomId);
        const room = env.LOCATION_ROOM.get(id);
        return room.fetch(request);
      }
      if (path === "/api/locations" && request.method === "POST") {
        const body = await request.json();
        console.log("\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501");
        console.log("[API] \u{1F4CD} HTTP \uC704\uCE58 \uC218\uC2E0");
        console.log(`[API] roomId: ${body.roomId}`);
        console.log(`[API] userId: ${body.userId}`);
        console.log(`[API] nickname: ${body.nickname}`);
        if (body.locations?.[0]) {
          console.log(`[API] \uC704\uCE58: ${body.locations[0].latitude.toFixed(6)}, ${body.locations[0].longitude.toFixed(6)}`);
        }
        console.log("\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501");
        if (!body.roomId || !body.userId || !body.locations?.length) {
          return new Response(JSON.stringify({ error: "Missing required fields" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }
        const id = env.LOCATION_ROOM.idFromName(body.roomId);
        const room = env.LOCATION_ROOM.get(id);
        const updateRequest = new Request("http://internal/update-location", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: body.userId,
            nickname: body.nickname || "Anonymous",
            latitude: body.locations[0].latitude,
            longitude: body.locations[0].longitude,
            timestamp: body.locations[0].timestamp
          })
        });
        await room.fetch(updateRequest);
        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }
      if (path === "/health") {
        return new Response(JSON.stringify({ status: "ok" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }
      return new Response("Not Found", { status: 404, headers: corsHeaders });
    } catch (error) {
      console.error("Error:", error);
      return new Response("Internal Server Error", { status: 500, headers: corsHeaders });
    }
  }
};

// ../node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    return Response.json(error, {
      status: 500,
      headers: { "MF-Experimental-Error-Stack": "true" }
    });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-9ieMdx/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// ../node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-9ieMdx/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  LocationRoom,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
