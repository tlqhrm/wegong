import { useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Share,
  Alert,
  FlatList,
  Platform,
  StyleSheet,
  BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocation } from '../hooks/useLocation';
import { NaverMap } from './index';
import { authService } from '../services/auth';
import { useRoomContext } from '../contexts/RoomContext';

interface RoomScreenProps {
  visible: boolean;
}

export function RoomScreen({ visible }: RoomScreenProps) {
  const { roomId, nickname, leaveRoom } = useRoomContext();
  const prevRoomRef = useRef<string | null>(null);

  const {
    myLocation,
    heading,
    otherLocations,
    isTracking,
    isConnected,
    permissionGranted,
    permissionStatus,
    requestPermissions,
    startLocationTracking,
    stopLocationTracking
  } = useLocation();

  const userId = authService.getUserId();

  // 방 입장/변경 시 추적 시작
  useEffect(() => {
    if (!visible || !roomId || !nickname || !userId || !permissionGranted) {
      return;
    }

    // 같은 방이면 재시작 안함
    if (prevRoomRef.current === roomId && isTracking) {
      console.log('🚪 [RoomScreen] 같은 방, 추적 유지');
      return;
    }

    // 이전 방이 있으면 먼저 정리
    if (prevRoomRef.current && prevRoomRef.current !== roomId) {
      console.log('🚪 [RoomScreen] 이전 방 정리:', prevRoomRef.current);
      stopLocationTracking();
    }

    console.log('🚪 [RoomScreen] 새 방 입장:', roomId);
    prevRoomRef.current = roomId;
    startLocationTracking(roomId, userId, nickname);
  }, [visible, roomId, nickname, userId, permissionGranted, isTracking]);

  // 화면 숨김 시 추적 중지 (선택적 - 백그라운드 유지하려면 주석처리)
  useEffect(() => {
    if (!visible && isTracking) {
      console.log('🚪 [RoomScreen] 화면 숨김, 추적 중지');
      stopLocationTracking();
      prevRoomRef.current = null;
    }
  }, [visible]);

  // Android 하드웨어 뒤로가기 버튼 처리
  useEffect(() => {
    if (!visible) return;

    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true; // 이벤트 소비 (기본 동작 방지)
    });

    return () => backHandler.remove();
  }, [visible]);

  // 뒤로가기 (확인 없이 바로)
  const handleBack = () => {
    stopLocationTracking();
    prevRoomRef.current = null;
    leaveRoom();
  };

  const handleShare = async () => {
    if (!roomId || !userId) return;

    const webUrl = `https://wegong.pages.dev?room=${roomId}&user=${userId}`;
    try {
      await Share.share({
        message: `${nickname}님이 위치를 공유했어요!\n${webUrl}`,
        url: webUrl // iOS
      });
    } catch (error) {
      console.error('Share error:', error);
    }
  };

  const handleLeave = () => {
    Alert.alert(
      '방 나가기',
      '정말 나가시겠습니까?',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '나가기',
          style: 'destructive',
          onPress: () => {
            stopLocationTracking();
            prevRoomRef.current = null;
            leaveRoom();
          }
        }
      ]
    );
  };

  // 모든 hooks는 조건부 return 이전에 호출되어야 함
  const allLocations = useMemo(() => {
    const uniqueOthers = new Map<string, typeof otherLocations[0]>();
    for (const loc of otherLocations) {
      uniqueOthers.set(loc.userId, loc);
    }

    const locations = Array.from(uniqueOthers.values());

    if (myLocation && userId && nickname) {
      locations.unshift({
        userId,
        nickname: `${nickname} (나)`,
        latitude: myLocation.coords.latitude,
        longitude: myLocation.coords.longitude,
        timestamp: myLocation.timestamp
      });
    }
    return locations;
  }, [myLocation, otherLocations, userId, nickname]);

  // WebView 재사용을 위해 visible=false여도 컴포넌트는 마운트 유지
  // 단, roomId가 없으면 완전히 숨김
  if (!roomId || !nickname) {
    return null;
  }

  // visible=false면 화면만 숨김 (WebView는 유지)
  const containerStyle = [
    styles.container,
    !visible && styles.hidden
  ];

  // 권한 체크 중
  if (permissionStatus === null) {
    return (
      <View style={styles.container}>
        <View className="flex-1 justify-center items-center bg-background p-6">
          <View className="w-20 h-20 rounded-full bg-primary/10 items-center justify-center mb-4">
            <Text className="text-4xl">⚙️</Text>
          </View>
          <Text className="text-xl font-bold text-text mb-2">권한 확인 중</Text>
          <Text className="text-base text-text-secondary text-center">
            앱 사용을 위해 권한 허용이 필요합니다
          </Text>
        </View>
      </View>
    );
  }

  // 권한 없으면 권한 요청 화면
  if (!permissionGranted) {
    const PermissionItem = ({
      granted,
      icon,
      title,
      description,
      required = true
    }: {
      granted: boolean;
      icon: string;
      title: string;
      description: string;
      required?: boolean;
    }) => (
      <View className={`flex-row items-center p-4 rounded-2xl mb-3 ${granted ? 'bg-success/10' : 'bg-background-card'}`}>
        <View className={`w-12 h-12 rounded-full items-center justify-center ${granted ? 'bg-success/20' : 'bg-primary/10'}`}>
          <Text className="text-2xl">{icon}</Text>
        </View>
        <View className="flex-1 ml-4">
          <View className="flex-row items-center flex-wrap">
            <Text className={`text-base font-semibold ${granted ? 'text-success' : 'text-text'}`}>
              {title}
            </Text>
            <View className={`ml-2 px-2 py-0.5 rounded-full ${required ? 'bg-danger/20' : 'bg-text-muted/20'}`}>
              <Text className={`text-xs font-medium ${required ? 'text-danger' : 'text-text-muted'}`}>
                {required ? '필수' : '선택'}
              </Text>
            </View>
            {granted && (
              <View className="ml-2 bg-success px-2 py-0.5 rounded-full">
                <Text className="text-white text-xs font-medium">허용됨</Text>
              </View>
            )}
          </View>
          <Text className="text-sm text-text-muted mt-1">{description}</Text>
        </View>
        {!granted && (
          <View className="w-6 h-6 rounded-full border-2 border-border items-center justify-center" />
        )}
        {granted && (
          <View className="w-6 h-6 rounded-full bg-success items-center justify-center">
            <Text className="text-white text-xs font-bold">✓</Text>
          </View>
        )}
      </View>
    );

    return (
      <View style={styles.container}>
        <View className="flex-1 bg-background">
          <View className="items-center pt-12 pb-6">
            <View className="w-20 h-20 rounded-full bg-primary/10 items-center justify-center mb-4">
              <Text className="text-4xl">⚙️</Text>
            </View>
            <Text className="text-xl font-bold text-text mb-2">권한 설정</Text>
            <Text className="text-base text-text-secondary text-center px-8">
              위치 공유를 위해 권한을 허용해 주세요
            </Text>
          </View>

          <View className="flex-1 px-6">
            <PermissionItem
              granted={permissionStatus.location}
              icon="🗺️"
              title="위치 권한"
              description="백그라운드에서도 위치를 공유합니다"
            />

            {Platform.OS === 'android' && (
              <PermissionItem
                granted={permissionStatus.motion}
                icon="🏃"
                title="신체 활동"
                description="이동/정지 감지로 배터리를 절약합니다"
              />
            )}

            <PermissionItem
              granted={permissionStatus.notification}
              icon="🔔"
              title="알림"
              description="위치 공유 상태를 알려드립니다"
            />
          </View>

          <View className="px-6 pb-8">
            <TouchableOpacity
              className="bg-primary py-4 rounded-2xl items-center mb-3"
              onPress={requestPermissions}
              activeOpacity={0.8}
            >
              <Text className="text-white text-lg font-bold">권한 허용하기</Text>
            </TouchableOpacity>
            <TouchableOpacity
              className="py-3 items-center"
              onPress={leaveRoom}
              activeOpacity={0.6}
            >
              <Text className="text-text-secondary text-base">돌아가기</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={containerStyle} pointerEvents={visible ? 'auto' : 'none'}>
      <View className="flex-1 bg-background">
        {/* 헤더 */}
        <View className="flex-row items-center p-4 bg-background-card border-b border-border">
          {/* 뒤로가기 버튼 */}
          <TouchableOpacity
            onPress={handleBack}
            className="mr-3 p-1"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text className="text-2xl text-primary">←</Text>
          </TouchableOpacity>

          {/* 방 정보 */}
          <View className="flex-1">
            <Text className="text-lg font-bold text-text">방 코드: {roomId}</Text>
            <View className="flex-row items-center mt-1">
              <View className={`w-2 h-2 rounded-full mr-1.5 ${isConnected ? 'bg-connected' : 'bg-disconnected'}`} />
              <Text className="text-xs text-text-secondary">
                {isConnected ? '연결됨' : '연결 중...'}
              </Text>
            </View>
          </View>

          {/* 공유 버튼 */}
          <TouchableOpacity className="bg-primary px-4 py-2 rounded-lg" onPress={handleShare}>
            <Text className="text-white font-bold">공유</Text>
          </TouchableOpacity>
        </View>

        {/* 네이버 지도 */}
        <View className="flex-1">
          <NaverMap
            myLocation={myLocation ? {
              latitude: myLocation.coords.latitude,
              longitude: myLocation.coords.longitude
            } : null}
            heading={heading}
            otherLocations={otherLocations}
          />
        </View>

        {/* 참여자 목록 */}
        <View className="bg-background-card rounded-t-3xl p-4 max-h-52">
          <Text className="text-base font-bold text-text mb-3">
            참여자 ({allLocations.length}명)
          </Text>
          <FlatList
            data={allLocations}
            keyExtractor={(item) => item.userId}
            renderItem={({ item }) => (
              <View className="flex-row items-center py-2">
                <View className="w-10 h-10 rounded-full bg-primary justify-center items-center mr-3">
                  <Text className="text-white text-lg font-bold">
                    {item.nickname.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-text">{item.nickname}</Text>
                  <Text className="text-xs text-text-muted mt-0.5">
                    {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                  </Text>
                </View>
              </View>
            )}
            ListEmptyComponent={
              <Text className="text-center text-text-muted py-4">아직 참여자가 없습니다</Text>
            }
          />
        </View>

        {/* 하단 버튼 */}
        <TouchableOpacity className="bg-danger mx-4 mb-4 p-4 rounded-xl items-center" onPress={handleLeave}>
          <Text className="text-white text-base font-bold">방 나가기</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#fff',
  },
  hidden: {
    opacity: 0,
    // 화면 밖으로 이동 (WebView는 마운트 유지)
    transform: [{ translateX: -9999 }],
  },
});