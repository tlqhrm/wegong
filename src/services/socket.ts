import { UserLocation } from '../types';
import { API } from '../constants';

type LocationCallback = (locations: UserLocation[]) => void;
type ConnectionCallback = (connected: boolean) => void;

class SocketService {
  private socket: WebSocket | null = null;
  private roomId: string | null = null;
  private userId: string | null = null;
  private nickname: string | null = null;
  private locationCallbacks: Set<LocationCallback> = new Set();
  private connectionCallbacks: Set<ConnectionCallback> = new Set();
  private reconnectTimeout: NodeJS.Timeout | null = null;
  private pingInterval: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private readonly PING_INTERVAL = 25000; // 25초마다 ping (DO 하이버네이션 방지)

  connect(roomId: string, userId: string, nickname: string): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.disconnect();
    }

    this.roomId = roomId;
    this.userId = userId;
    this.nickname = nickname;
    this.reconnectAttempts = 0;

    this.createConnection();
  }

  private createConnection(): void {
    if (!this.roomId || !this.userId || !this.nickname) return;

    const url = `${API.WS_URL}/ws/${this.roomId}?userId=${encodeURIComponent(this.userId)}&nickname=${encodeURIComponent(this.nickname)}`;

    console.log('[Socket] Connecting to:', url);

    this.socket = new WebSocket(url);

    this.socket.onopen = () => {
      console.log('🔌 [Socket] ✅ 연결됨');
      this.reconnectAttempts = 0;
      this.notifyConnectionChange(true);
      this.startPing();
    };

    this.socket.onclose = (event) => {
      console.log(`🔌 [Socket] ❌ 연결 끊김 (code: ${event.code})`);
      this.stopPing();
      this.notifyConnectionChange(false);
      this.attemptReconnect();
    };

    this.socket.onerror = (error) => {
      console.error('[Socket] Error:', error);
    };

    this.socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === 'locations' && Array.isArray(data.locations)) {
          this.notifyLocationUpdate(data.locations);
        } else if (data.type === 'join') {
          console.log('[Socket] User joined:', data.nickname);
        } else if (data.type === 'leave') {
          console.log('[Socket] User left:', data.nickname);
        }
      } catch (error) {
        console.error('[Socket] Message parse error:', error);
      }
    };
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.log('[Socket] Max reconnect attempts reached');
      return;
    }

    if (!this.roomId) return;

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);

    console.log(`[Socket] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);

    this.reconnectTimeout = setTimeout(() => {
      this.createConnection();
    }, delay);
  }

  disconnect(): void {
    this.stopPing();

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }

    this.roomId = null;
    this.userId = null;
    this.nickname = null;
    this.reconnectAttempts = this.maxReconnectAttempts; // Prevent reconnect
  }

  private startPing(): void {
    this.stopPing();
    this.pingInterval = setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify({ type: 'ping' }));
      }
    }, this.PING_INTERVAL);
  }

  private stopPing(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  sendLocation(latitude: number, longitude: number): void {
    if (this.socket?.readyState !== WebSocket.OPEN) {
      console.log('🔌 [Socket] 전송 실패 - 연결 안됨');
      return;
    }

    this.socket.send(JSON.stringify({
      type: 'location',
      latitude,
      longitude,
      timestamp: Date.now()
    }));

    console.log(`🔌 [Socket] 위치 전송: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`);
  }

  onLocationUpdate(callback: LocationCallback): () => void {
    this.locationCallbacks.add(callback);
    return () => this.locationCallbacks.delete(callback);
  }

  onConnectionChange(callback: ConnectionCallback): () => void {
    this.connectionCallbacks.add(callback);
    return () => this.connectionCallbacks.delete(callback);
  }

  private notifyLocationUpdate(locations: UserLocation[]): void {
    // 자기 자신의 위치는 제외하고 전달
    const filteredLocations = locations.filter(loc => loc.userId !== this.userId);
    this.locationCallbacks.forEach(cb => cb(filteredLocations));
  }

  private notifyConnectionChange(connected: boolean): void {
    this.connectionCallbacks.forEach(cb => cb(connected));
  }

  isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  getRoomId(): string | null {
    return this.roomId;
  }
}

export const socketService = new SocketService();
