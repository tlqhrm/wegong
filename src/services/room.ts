import * as SecureStore from 'expo-secure-store';

const STORAGE_KEY = 'wegong_rooms';

export interface RoomInfo {
  roomId: string;
  nickname: string;
  joinedAt: number;
  lastActiveAt: number;
}

class RoomService {
  private rooms: RoomInfo[] = [];

  async initialize(): Promise<void> {
    const stored = await SecureStore.getItemAsync(STORAGE_KEY);
    if (stored) {
      try {
        this.rooms = JSON.parse(stored);
      } catch {
        this.rooms = [];
      }
    }
  }

  getRooms(): RoomInfo[] {
    // 최근 활동순 정렬
    return [...this.rooms].sort((a, b) => b.lastActiveAt - a.lastActiveAt);
  }

  async joinRoom(roomId: string, nickname: string): Promise<void> {
    const existingIndex = this.rooms.findIndex(r => r.roomId === roomId);

    if (existingIndex >= 0) {
      // 기존 방 업데이트
      this.rooms[existingIndex].nickname = nickname;
      this.rooms[existingIndex].lastActiveAt = Date.now();
    } else {
      // 새 방 추가
      this.rooms.push({
        roomId,
        nickname,
        joinedAt: Date.now(),
        lastActiveAt: Date.now()
      });
    }

    await this.save();
  }

  async leaveRoom(roomId: string): Promise<void> {
    this.rooms = this.rooms.filter(r => r.roomId !== roomId);
    await this.save();
  }

  async updateLastActive(roomId: string): Promise<void> {
    const room = this.rooms.find(r => r.roomId === roomId);
    if (room) {
      room.lastActiveAt = Date.now();
      await this.save();
    }
  }

  private async save(): Promise<void> {
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(this.rooms));
  }
}

export const roomService = new RoomService();
