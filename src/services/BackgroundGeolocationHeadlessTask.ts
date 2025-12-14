import BackgroundGeolocation, { HeadlessEvent } from 'react-native-background-geolocation';

const API_URL = 'https://wegong-worker.wjstls123.workers.dev';

/**
 * Android Headless Task
 * 앱이 종료된 상태에서도 위치 이벤트 처리
 */
const BackgroundGeolocationHeadlessTask = async (event: HeadlessEvent) => {
  console.log('💀 [Headless] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`💀 [Headless] 이벤트: ${event.name}`);

  switch (event.name) {
    case 'location':
      await handleLocation(event.params);
      break;

    case 'motionchange':
      console.log(`💀 [Headless] 모션: ${event.params.isMoving ? '이동' : '정지'}`);
      break;

    case 'heartbeat':
      console.log('💀 [Headless] Heartbeat');
      if (event.params?.location) {
        await handleLocation(event.params.location);
      }
      break;

    case 'terminate':
      console.log('💀 [Headless] 앱 종료됨');
      break;

    default:
      console.log(`💀 [Headless] 기타: ${event.name}`);
  }

  console.log('💀 [Headless] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
};

/**
 * 위치 이벤트 처리 - HTTP API로 서버에 전송
 */
async function handleLocation(location: any): Promise<void> {
  try {
    const { latitude, longitude } = location.coords;
    const timestamp = new Date(location.timestamp).getTime();
    const extras = location.extras || {};
    const { roomId, userId, nickname } = extras;

    console.log(`💀 [Headless] 위치: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`);
    console.log(`💀 [Headless] extras: roomId=${roomId}, userId=${userId}, nickname=${nickname}`);

    if (!roomId || !userId) {
      console.log('💀 [Headless] ⚠️ 방 정보 없음 - 전송 스킵');
      return;
    }

    console.log('💀 [Headless] HTTP 전송 시도...');

    const response = await fetch(`${API_URL}/api/locations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId,
        userId,
        nickname,
        locations: [{ latitude, longitude, timestamp }]
      })
    });

    if (response.ok) {
      console.log('💀 [Headless] ✅ HTTP 전송 성공');
    } else {
      console.log(`💀 [Headless] ❌ HTTP 전송 실패: ${response.status}`);
    }
  } catch (error) {
    console.error('💀 [Headless] ❌ 에러:', error);
  }
}

BackgroundGeolocation.registerHeadlessTask(BackgroundGeolocationHeadlessTask);

export default BackgroundGeolocationHeadlessTask;
