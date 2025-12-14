export interface Location {
  id?: number;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp: number;
  synced: boolean;
}

export interface UserLocation {
  userId: string;
  nickname: string;
  latitude: number;
  longitude: number;
  timestamp: number;
}

export interface Room {
  id: string;
  name: string;
  createdAt: number;
}

export interface SocketMessage {
  type: 'location' | 'join' | 'leave';
  payload: unknown;
}
