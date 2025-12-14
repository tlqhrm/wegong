import { createContext, useContext, useState, useCallback, ReactNode } from 'react';

interface RoomState {
  roomId: string | null;
  nickname: string | null;
  isVisible: boolean;
}

interface RoomContextType {
  /** 현재 방 정보 */
  roomId: string | null;
  nickname: string | null;
  /** 방 화면이 보이는지 여부 */
  isInRoom: boolean;
  /** 방 입장 */
  enterRoom: (roomId: string, nickname: string) => void;
  /** 방 퇴장 (숨기기만, WebView 언마운트 X) */
  leaveRoom: () => void;
}

const RoomContext = createContext<RoomContextType | null>(null);

export function useRoomContext() {
  const context = useContext(RoomContext);
  if (!context) {
    throw new Error('useRoomContext must be used within RoomProvider');
  }
  return context;
}

interface RoomProviderProps {
  children: ReactNode;
}

export function RoomProvider({ children }: RoomProviderProps) {
  const [roomState, setRoomState] = useState<RoomState>({
    roomId: null,
    nickname: null,
    isVisible: false,
  });

  const enterRoom = useCallback((roomId: string, nickname: string) => {
    console.log('🚪 [RoomContext] enterRoom:', roomId, nickname);
    setRoomState({ roomId, nickname, isVisible: true });
  }, []);

  const leaveRoom = useCallback(() => {
    console.log('🚪 [RoomContext] leaveRoom (hide only)');
    // roomId는 유지하고 isVisible만 false로 (WebView 재사용을 위해)
    setRoomState(prev => ({ ...prev, isVisible: false }));
  }, []);

  return (
    <RoomContext.Provider
      value={{
        roomId: roomState.roomId,
        nickname: roomState.nickname,
        isInRoom: roomState.isVisible,
        enterRoom,
        leaveRoom,
      }}
    >
      {children}
    </RoomContext.Provider>
  );
}