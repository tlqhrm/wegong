import { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ScrollView
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { roomService, RoomInfo } from '../src/services/room';
import { useRoomContext } from '../src/contexts/RoomContext';

export default function HomeScreen() {
  const [roomCode, setRoomCode] = useState('');
  const [nickname, setNickname] = useState('');
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const { enterRoom } = useRoomContext();

  // 화면 포커스될 때마다 방 목록 새로고침
  useFocusEffect(
    useCallback(() => {
      setRooms(roomService.getRooms());
    }, [])
  );

  const generateRoomCode = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  };

  const handleCreateRoom = async () => {
    if (!nickname.trim()) {
      Alert.alert('알림', '닉네임을 입력해주세요');
      return;
    }

    const newRoomCode = generateRoomCode();
    await roomService.joinRoom(newRoomCode, nickname.trim());

    // router.push 대신 enterRoom으로 방 화면 표시
    enterRoom(newRoomCode, nickname.trim());
  };

  const handleJoinRoom = async () => {
    if (!nickname.trim()) {
      Alert.alert('알림', '닉네임을 입력해주세요');
      return;
    }

    if (!roomCode.trim()) {
      Alert.alert('알림', '방 코드를 입력해주세요');
      return;
    }

    const code = roomCode.toUpperCase().trim();
    await roomService.joinRoom(code, nickname.trim());

    // router.push 대신 enterRoom으로 방 화면 표시
    enterRoom(code, nickname.trim());
  };

  const handleRejoinRoom = async (room: RoomInfo) => {
    await roomService.updateLastActive(room.roomId);

    // router.push 대신 enterRoom으로 방 화면 표시
    enterRoom(room.roomId, room.nickname);
  };

  const handleDeleteRoom = (room: RoomInfo) => {
    Alert.alert(
      '방 삭제',
      `"${room.roomId}" 방을 목록에서 삭제할까요?`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            await roomService.leaveRoom(room.roomId);
            setRooms(roomService.getRooms());
          }
        }
      ]
    );
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - timestamp;

    if (diff < 60000) return '방금 전';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}분 전`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}시간 전`;
    if (date.toDateString() === now.toDateString()) return '오늘';

    return `${date.getMonth() + 1}/${date.getDate()}`;
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-5xl font-bold text-primary text-center mb-2">위공</Text>
        <Text className="text-base text-text-secondary text-center mb-12">실시간 위치 공유</Text>

        <View className="mb-4">
          <Text className="text-sm text-text font-semibold mb-2">닉네임</Text>
          <TextInput
            className="bg-background-card rounded-xl p-4 text-base border border-border"
            placeholder="닉네임을 입력하세요"
            value={nickname}
            onChangeText={setNickname}
            maxLength={20}
          />
        </View>

        <View className="mb-4">
          <Text className="text-sm text-text font-semibold mb-2">방 코드 (참여시)</Text>
          <TextInput
            className="bg-background-card rounded-xl p-4 text-base border border-border"
            placeholder="6자리 코드"
            value={roomCode}
            onChangeText={setRoomCode}
            autoCapitalize="characters"
            maxLength={6}
          />
        </View>

        <TouchableOpacity
          className="bg-primary rounded-xl p-4 items-center mt-3"
          onPress={handleCreateRoom}
        >
          <Text className="text-base font-bold text-white">새 방 만들기</Text>
        </TouchableOpacity>

        <TouchableOpacity
          className="bg-background-card border-2 border-primary rounded-xl p-4 items-center mt-3"
          onPress={handleJoinRoom}
        >
          <Text className="text-base font-bold text-primary">방 참여하기</Text>
        </TouchableOpacity>

        {/* 참여했던 방 목록 */}
        {rooms.length > 0 && (
          <View className="mt-8 bg-background-card rounded-xl p-4">
            <Text className="text-base font-bold text-text mb-3">최근 방</Text>
            {rooms.map((room) => (
              <TouchableOpacity
                key={room.roomId}
                className="flex-row justify-between items-center py-3 border-b border-border-light"
                onPress={() => handleRejoinRoom(room)}
                onLongPress={() => handleDeleteRoom(room)}
              >
                <View className="flex-1">
                  <Text className="text-base font-semibold text-primary">{room.roomId}</Text>
                  <Text className="text-xs text-text-muted mt-0.5">{room.nickname}</Text>
                </View>
                <Text className="text-xs text-text-muted">{formatTime(room.lastActiveAt)}</Text>
              </TouchableOpacity>
            ))}
            <Text className="text-xs text-text-hint text-center mt-3">길게 눌러서 삭제</Text>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}