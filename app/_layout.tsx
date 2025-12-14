import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  View,
  Text,
  TouchableOpacity,
  Linking,
  AppState,
  Platform,
  ActivityIndicator
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { authService } from '../src/services/auth';
import { roomService } from '../src/services/room';
import {
  checkAllPermissions,
  requestAllPermissions,
  PermissionStatus
} from '../src/services/location';
import { RoomProvider, useRoomContext } from '../src/contexts/RoomContext';
import { RoomScreen } from '../src/components/RoomScreen';

// Android Headless Task 등록
if (Platform.OS === 'android') {
  require('../src/services/BackgroundGeolocationHeadlessTask');
}

export default function RootLayout() {
  const [isReady, setIsReady] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<PermissionStatus | null>(null);

  useEffect(() => {
    const init = async () => {
      console.log('🔵 [App] 초기화 시작...');
      try {
        await authService.initialize();
        console.log('🔵 [App] authService 완료');
        await roomService.initialize();
        console.log('🔵 [App] roomService 완료');
        console.log('🔵 [App] 권한 요청 시작...');
        const status = await requestAllPermissions();
        console.log('🔵 [App] 권한 결과:', JSON.stringify(status));
        setPermissionStatus(status);
        setIsReady(true);
      } catch (error) {
        console.error('🔴 [App] 초기화 에러:', error);
        setIsReady(true);
      }
    };
    init();
  }, []);

  // 설정에서 돌아왔을 때 권한 상태 체크
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state === 'active' && isReady) {
        const status = await checkAllPermissions();
        setPermissionStatus(status);
      }
    });

    return () => subscription.remove();
  }, [isReady]);

  // 로딩 중
  if (!isReady) {
    return (
      <SafeAreaProvider>
        <View className="flex-1 justify-center items-center bg-white">
          <ActivityIndicator size="large" color="#3B82F6" />
        </View>
      </SafeAreaProvider>
    );
  }

  // 권한 미허용 시 권한 설정 화면
  if (!permissionStatus?.allGranted) {
    const PermissionRow = ({
      granted,
      title,
      required = false
    }: {
      granted: boolean;
      title: string;
      required?: boolean;
    }) => (
      <View className="flex-row items-center justify-between py-4 border-b border-gray-100">
        <View className="flex-row items-center">
          <Text className="text-[16px] text-gray-900">{title}</Text>
          {required && (
            <View className="ml-2 bg-gray-900 px-1.5 py-0.5 rounded">
              <Text className="text-[10px] font-medium text-white">필수</Text>
            </View>
          )}
        </View>
        <View className={`w-5 h-5 rounded-full items-center justify-center ${granted ? 'bg-blue-500' : 'border-2 border-gray-300'}`}>
          {granted && <Text className="text-white text-[11px] font-bold">✓</Text>}
        </View>
      </View>
    );

    return (
      <SafeAreaProvider>
        <SafeAreaView className="flex-1 bg-white">
          <StatusBar style="dark" />

          <View className="flex-1 px-6 pt-16">
            {/* 헤더 */}
            <Text className="text-[28px] font-bold text-gray-900 mb-2">
              권한이 필요합니다
            </Text>
            <Text className="text-[15px] text-gray-500 mb-10">
              위치 공유 서비스 이용을 위해{'\n'}아래 권한을 허용해주세요.
            </Text>

            {/* 권한 목록 */}
            <View>
              <PermissionRow
                granted={permissionStatus?.location ?? false}
                title="위치 정보 (항상 허용)"
                required={true}
              />

              {Platform.OS === 'android' && (
                <PermissionRow
                  granted={permissionStatus?.motion ?? false}
                  title="신체 활동"
                  required={true}
                />
              )}

              <PermissionRow
                granted={permissionStatus?.notification ?? false}
                title="알림"
                required={true}
              />
            </View>
          </View>

          {/* 하단 버튼 */}
          <View className="px-6 pb-8">
            <TouchableOpacity
              className="bg-gray-900 py-4 rounded-xl items-center"
              onPress={() => Linking.openSettings()}
              activeOpacity={0.85}
            >
              <Text className="text-white text-[16px] font-semibold">설정으로 이동</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <RoomProvider>
        <AppContent />
      </RoomProvider>
    </SafeAreaProvider>
  );
}

// RoomContext를 사용하기 위한 내부 컴포넌트
function AppContent() {
  const { isInRoom } = useRoomContext();

  return (
    <View className="flex-1">
      <StatusBar style="dark" />
      {/* 기본 Stack - index만 */}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#4A90D9' },
          headerTintColor: '#fff',
          headerTitleStyle: { fontWeight: 'bold' },
        }}
      >
        <Stack.Screen
          name="index"
          options={{ title: '위공', headerShown: false }}
        />
        {/* room/[id]는 더 이상 사용하지 않음 - 파일은 유지 (라우팅 에러 방지) */}
        <Stack.Screen
          name="room/[id]"
          options={{ headerShown: false }}
        />
      </Stack>

      {/* RoomScreen - 항상 마운트, isInRoom에 따라 visible */}
      <RoomScreen visible={isInRoom} />
    </View>
  );
}
