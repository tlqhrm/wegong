import * as SecureStore from 'expo-secure-store';

const STORAGE_KEYS = {
  USER_ID: 'wegong_userId',
  NICKNAME: 'wegong_nickname',
} as const;

/**
 * 디바이스 고유 ID 생성
 * 추후 소셜 로그인 시 해당 ID로 교체
 */
function generateDeviceId(): string {
  return `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

class AuthService {
  private userId: string | null = null;
  private nickname: string | null = null;

  /**
   * 앱 시작 시 호출 - 저장된 userId 불러오기 또는 새로 생성
   */
  async initialize(): Promise<void> {
    let storedUserId = await SecureStore.getItemAsync(STORAGE_KEYS.USER_ID);

    if (!storedUserId) {
      storedUserId = generateDeviceId();
      await SecureStore.setItemAsync(STORAGE_KEYS.USER_ID, storedUserId);
    }

    this.userId = storedUserId;
    this.nickname = await SecureStore.getItemAsync(STORAGE_KEYS.NICKNAME);
  }

  getUserId(): string {
    if (!this.userId) {
      throw new Error('AuthService not initialized. Call initialize() first.');
    }
    return this.userId;
  }

  getNickname(): string | null {
    return this.nickname;
  }

  async setNickname(nickname: string): Promise<void> {
    this.nickname = nickname;
    await SecureStore.setItemAsync(STORAGE_KEYS.NICKNAME, nickname);
  }

  /**
   * 소셜 로그인 후 호출 - userId를 소셜 ID로 교체
   */
  async setSocialUserId(socialId: string): Promise<void> {
    this.userId = socialId;
    await SecureStore.setItemAsync(STORAGE_KEYS.USER_ID, socialId);
  }

  /**
   * 로그아웃 시 디바이스 ID로 리셋
   */
  async resetToDeviceId(): Promise<void> {
    const deviceId = generateDeviceId();
    this.userId = deviceId;
    await SecureStore.setItemAsync(STORAGE_KEYS.USER_ID, deviceId);
  }

  /**
   * 전체 초기화 (앱 데이터 삭제 시)
   */
  async clear(): Promise<void> {
    this.userId = null;
    this.nickname = null;
    await SecureStore.deleteItemAsync(STORAGE_KEYS.USER_ID);
    await SecureStore.deleteItemAsync(STORAGE_KEYS.NICKNAME);
  }
}

export const authService = new AuthService();
