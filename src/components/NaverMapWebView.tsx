import { useRef, useEffect, useCallback, useMemo, useState } from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { UserLocation } from '../types';

// 네이버 클라우드 Maps 클라이언트 ID
const NAVER_CLIENT_ID = 'q99cihrnuy';

interface Camera {
  latitude: number;
  longitude: number;
  zoom?: number;
}

// 위치 모드
export type LocationMode = 'none' | 'follow' | 'compass';

interface NaverMapProps {
  /** 내 위치 */
  myLocation?: { latitude: number; longitude: number } | null;
  /** 내가 보고 있는 방향 (0-360도, 북쪽이 0) */
  heading?: number | null;
  /** 다른 사용자들 위치 */
  otherLocations?: UserLocation[];
  /** 초기 카메라 위치 */
  initialCamera?: Camera;
}

const DEFAULT_CAMERA: Camera = {
  latitude: 37.5666102,
  longitude: 126.9783881,
  zoom: 16,
};

// userId 기준 중복 제거
function dedupeByUserId(locations: UserLocation[]): UserLocation[] {
  const map = new Map<string, UserLocation>();
  for (const loc of locations) {
    map.set(loc.userId, loc);
  }
  return Array.from(map.values());
}

// 네이버 지도 HTML 생성
function generateMapHTML(initialCamera: Camera): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <script src="https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${NAVER_CLIENT_ID}"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body, #map { width: 100%; height: 100%; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    // 지도 초기화
    var map = new naver.maps.Map('map', {
      center: new naver.maps.LatLng(${initialCamera.latitude}, ${initialCamera.longitude}),
      zoom: ${initialCamera.zoom || 16},
      minZoom: 5,
      maxZoom: 18,
      zoomControl: false,
      mapDataControl: false,
      scaleControl: false
    });

    // 마커 저장소
    var myMarker = null;
    var myHeadingEl = null; // 방향 표시 엘리먼트
    var currentHeading = 0;
    var otherMarkers = {};
    var animationFrames = {}; // 애니메이션 프레임 저장

    // 부드러운 마커 이동 애니메이션
    function animateMarker(marker, markerId, targetLat, targetLng, duration) {
      // 기존 애니메이션 취소
      if (animationFrames[markerId]) {
        cancelAnimationFrame(animationFrames[markerId]);
      }

      var startPos = marker.getPosition();
      var startLat = startPos.lat();
      var startLng = startPos.lng();
      var startTime = performance.now();

      // 거리가 너무 멀면 애니메이션 없이 즉시 이동 (초기 위치 설정 등)
      var distance = Math.sqrt(Math.pow(targetLat - startLat, 2) + Math.pow(targetLng - startLng, 2));
      if (distance > 0.01) { // 약 1km 이상
        marker.setPosition(new naver.maps.LatLng(targetLat, targetLng));
        return;
      }

      function easeOutCubic(t) {
        return 1 - Math.pow(1 - t, 3);
      }

      function animate(currentTime) {
        var elapsed = currentTime - startTime;
        var progress = Math.min(elapsed / duration, 1);
        var easedProgress = easeOutCubic(progress);

        var currentLat = startLat + (targetLat - startLat) * easedProgress;
        var currentLng = startLng + (targetLng - startLng) * easedProgress;

        marker.setPosition(new naver.maps.LatLng(currentLat, currentLng));

        if (progress < 1) {
          animationFrames[markerId] = requestAnimationFrame(animate);
        } else {
          delete animationFrames[markerId];
        }
      }

      animationFrames[markerId] = requestAnimationFrame(animate);
    }

    // 내 위치 마커 아이콘 HTML (방향 표시 포함)
    function createMyMarkerIcon(heading) {
      // 시야각 부채꼴 SVG (60도 시야각, 그라데이션)
      var viewAngle = 60;
      var radius = 50;
      var startAngle = -viewAngle / 2;
      var endAngle = viewAngle / 2;

      // SVG 경로 계산 (부채꼴)
      var x1 = radius * Math.sin(startAngle * Math.PI / 180);
      var y1 = -radius * Math.cos(startAngle * Math.PI / 180);
      var x2 = radius * Math.sin(endAngle * Math.PI / 180);
      var y2 = -radius * Math.cos(endAngle * Math.PI / 180);

      var svg = '<svg width="120" height="120" style="position:absolute;top:-38px;left:-38px;pointer-events:none;">' +
        '<defs>' +
          '<radialGradient id="viewGrad" cx="50%" cy="100%" r="100%" fx="50%" fy="100%">' +
            '<stop offset="0%" style="stop-color:#4A90D9;stop-opacity:0.5"/>' +
            '<stop offset="100%" style="stop-color:#4A90D9;stop-opacity:0"/>' +
          '</radialGradient>' +
        '</defs>' +
        '<g transform="translate(60,60) rotate(' + heading + ')">' +
          '<path d="M0,0 L' + x1 + ',' + y1 + ' A' + radius + ',' + radius + ' 0 0,1 ' + x2 + ',' + y2 + ' Z" fill="url(#viewGrad)"/>' +
        '</g>' +
      '</svg>';

      return '<div id="my-marker" style="position:relative;width:44px;height:44px;">' +
        // 시야각 표시 (SVG 부채꼴)
        '<div id="heading-indicator">' + svg + '</div>' +
        // 외곽 펄스 애니메이션
        '<div style="position:absolute;top:8px;left:8px;width:28px;height:28px;border-radius:50%;background:rgba(74,144,217,0.2);animation:pulse 2s infinite;"></div>' +
        // 내 위치 점 (그라데이션)
        '<div style="position:absolute;top:10px;left:10px;width:24px;height:24px;border-radius:50%;background:linear-gradient(135deg,#5BA3E8 0%,#3D7BBF 100%);border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3);"></div>' +
        // 중앙 하이라이트
        '<div style="position:absolute;top:14px;left:14px;width:8px;height:8px;border-radius:50%;background:rgba(255,255,255,0.6);"></div>' +
      '</div>' +
      '<style>@keyframes pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.3);opacity:0.5}}</style>';
    }

    // 내 위치 마커 생성/업데이트
    function updateMyLocation(lat, lng) {
      var position = new naver.maps.LatLng(lat, lng);

      if (myMarker) {
        animateMarker(myMarker, 'my', lat, lng, 500); // 500ms 애니메이션
      } else {
        myMarker = new naver.maps.Marker({
          position: position,
          map: map,
          icon: {
            content: createMyMarkerIcon(currentHeading),
            anchor: new naver.maps.Point(22, 22)
          }
        });
      }
    }

    // 방향(heading) 업데이트
    function updateHeading(heading) {
      currentHeading = heading;
      // SVG 내부 g 요소 회전
      var indicator = document.getElementById('heading-indicator');
      if (indicator) {
        var svg = indicator.querySelector('svg g');
        if (svg) {
          svg.setAttribute('transform', 'translate(60,60) rotate(' + heading + ')');
        }
      }
    }

    // 지도 회전 (나침반 모드)
    function rotateMap(heading) {
      // 지도를 heading 방향으로 회전 (북쪽이 0도)
      // 사용자가 보는 방향이 위로 가도록 -heading으로 회전
      map.setOptions({ mapTypeId: 'normal' }); // 회전 지원하려면 설정 필요할 수 있음
      // 네이버 지도는 직접적인 회전 API가 제한적이므로, 마커 방향으로 대체
      // 실제 지도 회전은 CSS transform으로 처리
      var mapEl = document.getElementById('map');
      if (mapEl) {
        mapEl.style.transform = 'rotate(' + (-heading) + 'deg)';
        mapEl.style.transformOrigin = 'center center';
      }
    }

    // 지도 회전 리셋
    function resetMapRotation() {
      var mapEl = document.getElementById('map');
      if (mapEl) {
        mapEl.style.transform = 'rotate(0deg)';
      }
    }

    // 다른 사용자 마커 업데이트
    function updateOtherLocations(users) {
      // 기존 마커 중 없어진 사용자 제거
      var currentUserIds = users.map(function(u) { return u.userId; });
      Object.keys(otherMarkers).forEach(function(userId) {
        if (currentUserIds.indexOf(userId) === -1) {
          otherMarkers[userId].setMap(null);
          delete otherMarkers[userId];
          // 애니메이션도 정리
          if (animationFrames[userId]) {
            cancelAnimationFrame(animationFrames[userId]);
            delete animationFrames[userId];
          }
        }
      });

      // 사용자 마커 생성/업데이트
      users.forEach(function(user) {
        var position = new naver.maps.LatLng(user.latitude, user.longitude);

        if (otherMarkers[user.userId]) {
          animateMarker(otherMarkers[user.userId], user.userId, user.latitude, user.longitude, 500);
        } else {
          otherMarkers[user.userId] = new naver.maps.Marker({
            position: position,
            map: map,
            icon: {
              content: '<div style="position:relative;"><div style="width:20px;height:20px;border-radius:50%;background:#FF6B6B;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div><div style="position:absolute;top:24px;left:50%;transform:translateX(-50%);white-space:nowrap;background:rgba(0,0,0,0.7);color:#fff;padding:2px 6px;border-radius:4px;font-size:11px;">' + (user.nickname || '') + '</div></div>',
              anchor: new naver.maps.Point(10, 10)
            }
          });
        }
      });
    }

    // 카메라 이동
    function moveCamera(lat, lng, zoom) {
      map.panTo(new naver.maps.LatLng(lat, lng), {
        duration: 300,
        easing: 'easeOutCubic'
      });
      if (zoom) {
        map.setZoom(zoom);
      }
    }

    // 메시지 처리 함수
    function handleMessage(data) {
      switch (data.type) {
        case 'UPDATE_MY_LOCATION':
          updateMyLocation(data.latitude, data.longitude);
          break;
        case 'UPDATE_OTHER_LOCATIONS':
          updateOtherLocations(data.users || []);
          break;
        case 'MOVE_CAMERA':
          moveCamera(data.latitude, data.longitude, data.zoom);
          break;
        case 'UPDATE_HEADING':
          updateHeading(data.heading);
          break;
        case 'ROTATE_MAP':
          rotateMap(data.heading);
          break;
        case 'RESET_MAP_ROTATION':
          resetMapRotation();
          break;
      }
    }

    // React Native에서 메시지 수신
    window.addEventListener('message', function(event) {
      try {
        var data = JSON.parse(event.data);
        handleMessage(data);
      } catch (e) {
        console.error('Message parse error:', e);
      }
    });

    // Android에서도 메시지 수신 가능하도록
    document.addEventListener('message', function(event) {
      try {
        var data = JSON.parse(event.data);
        handleMessage(data);
      } catch (e) {
        console.error('Message parse error:', e);
      }
    });

    // 사용자가 지도를 드래그했을 때 알림
    naver.maps.Event.addListener(map, 'dragend', function() {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'USER_DRAG' }));
    });

    // 줌 변경 시 마커 강제 재렌더링 (사라짐 방지)
    var isZooming = false;
    naver.maps.Event.addListener(map, 'zoom_changed', function() {
      isZooming = true;
      // 마커들을 일시적으로 숨겼다가 다시 표시하여 강제 렌더링
      setTimeout(function() {
        if (myMarker) {
          var pos = myMarker.getPosition();
          myMarker.setPosition(pos);
        }
        Object.keys(otherMarkers).forEach(function(userId) {
          var marker = otherMarkers[userId];
          var pos = marker.getPosition();
          marker.setPosition(pos);
        });
        isZooming = false;
      }, 50);
    });

    // 지도 준비 완료 알림
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MAP_READY' }));

    // 에러 로깅
    window.onerror = function(msg, url, line, col, error) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'ERROR',
        message: msg,
        url: url,
        line: line
      }));
    };
  </script>
</body>
</html>
  `.trim();
}

export function NaverMapWebView({
  myLocation,
  heading,
  otherLocations = [],
  initialCamera = DEFAULT_CAMERA,
}: NaverMapProps) {
  const webViewRef = useRef<WebView>(null);
  const isMapReady = useRef(false);

  // 내부 상태: 위치 추적 모드
  const [locationMode, setLocationMode] = useState<LocationMode>('follow');
  const prevLocationModeRef = useRef<LocationMode>(locationMode);

  // WebView에 메시지 전송
  const sendMessage = useCallback((message: object) => {
    if (webViewRef.current && isMapReady.current) {
      webViewRef.current.postMessage(JSON.stringify(message));
    }
  }, []);

  // 위치 모드 변경 감지
  useEffect(() => {
    const prevMode = prevLocationModeRef.current;
    prevLocationModeRef.current = locationMode;

    // compass → 다른 모드: 지도 회전 리셋
    if (prevMode === 'compass' && locationMode !== 'compass') {
      sendMessage({ type: 'RESET_MAP_ROTATION' });
    }

    // 모드 변경 시 즉시 내 위치로 이동 (none 제외)
    if (locationMode !== 'none' && locationMode !== prevMode && myLocation) {
      sendMessage({
        type: 'MOVE_CAMERA',
        latitude: myLocation.latitude,
        longitude: myLocation.longitude,
      });
    }
  }, [locationMode, myLocation, sendMessage]);

  // 내 위치 업데이트
  useEffect(() => {
    if (myLocation) {
      sendMessage({
        type: 'UPDATE_MY_LOCATION',
        latitude: myLocation.latitude,
        longitude: myLocation.longitude,
      });

      // follow 또는 compass 모드: 내 위치 따라가기
      if (locationMode === 'follow' || locationMode === 'compass') {
        sendMessage({
          type: 'MOVE_CAMERA',
          latitude: myLocation.latitude,
          longitude: myLocation.longitude,
        });
      }
    }
  }, [myLocation?.latitude, myLocation?.longitude, locationMode, sendMessage]);

  // 방향(heading) 업데이트
  useEffect(() => {
    if (heading !== null && heading !== undefined) {
      sendMessage({
        type: 'UPDATE_HEADING',
        heading,
      });

      // compass 모드: 지도도 회전
      if (locationMode === 'compass') {
        sendMessage({
          type: 'ROTATE_MAP',
          heading,
        });
      }
    }
  }, [heading, locationMode, sendMessage]);

  // 다른 사용자 위치 업데이트
  useEffect(() => {
    const dedupedUsers = dedupeByUserId(otherLocations);
    sendMessage({
      type: 'UPDATE_OTHER_LOCATIONS',
      users: dedupedUsers,
    });
  }, [otherLocations, sendMessage]);

  // WebView 메시지 수신
  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);

      if (data.type === 'ERROR') {
        console.error('NaverMap Error:', data.message);
        return;
      }

      // 드래그하면 추적 해제
      if (data.type === 'USER_DRAG') {
        setLocationMode('none');
        return;
      }

      if (data.type === 'MAP_READY') {
        console.log('NaverMap Ready');
        isMapReady.current = true;

        // 지도 준비 완료 후 초기 데이터 전송
        if (myLocation) {
          sendMessage({
            type: 'UPDATE_MY_LOCATION',
            latitude: myLocation.latitude,
            longitude: myLocation.longitude,
          });

          sendMessage({
            type: 'MOVE_CAMERA',
            latitude: myLocation.latitude,
            longitude: myLocation.longitude,
            zoom: 16,
          });
        }

        if (heading !== null && heading !== undefined) {
          sendMessage({
            type: 'UPDATE_HEADING',
            heading,
          });
        }

        const dedupedUsers = dedupeByUserId(otherLocations);
        if (dedupedUsers.length > 0) {
          sendMessage({
            type: 'UPDATE_OTHER_LOCATIONS',
            users: dedupedUsers,
          });
        }
      }
    } catch (e) {
      console.error('WebView message parse error:', e);
    }
  }, [myLocation, heading, otherLocations, sendMessage]);

  // 내 위치 버튼 클릭
  // none → follow (내 위치로 이동 + 추적 활성화)
  // follow → 내 위치로 이동 (추적 유지)
  const handleLocationButtonPress = useCallback(() => {
    if (!myLocation) return;

    if (locationMode === 'none') {
      setLocationMode('follow');
    } else {
      // 이미 follow 모드면 내 위치로 카메라 이동만
      sendMessage({
        type: 'MOVE_CAMERA',
        latitude: myLocation.latitude,
        longitude: myLocation.longitude,
      });
    }
  }, [locationMode, myLocation, sendMessage]);

  const mapHtml = useMemo(() => generateMapHTML(initialCamera), []);
  const webViewSource = useMemo(() => ({ html: mapHtml, baseUrl: 'https://localhost' }), [mapHtml]);

  // 버튼 스타일 결정
  const isActive = locationMode !== 'none';
  const isCompass = locationMode === 'compass';

  return (
    <View style={styles.container}>
      <WebView
        ref={webViewRef}
        source={webViewSource}
        style={styles.webview}
        onMessage={handleMessage}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        originWhitelist={['*']}
        mixedContentMode="always"
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        allowFileAccess={true}
        allowFileAccessFromFileURLs={true}
        allowUniversalAccessFromFileURLs={true}
      />

      {/* 내 위치 버튼 */}
      <TouchableOpacity
        style={[styles.locationBtn, isActive && styles.locationBtnActive]}
        onPress={handleLocationButtonPress}
        activeOpacity={0.8}
      >
        <View style={styles.locationBtnInner}>
          {/* 원형 아이콘 */}
          <View style={[styles.locationIcon, isActive && styles.locationIconActive]}>
            <View style={[styles.locationDot, isActive && styles.locationDotActive]} />
          </View>
          {/* 나침반 모드일 때 화살표 표시 */}
          {isCompass && (
            <View style={styles.compassArrow} />
          )}
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
  locationBtn: {
    position: 'absolute',
    bottom: 20,
    right: 16,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'white',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  locationBtnActive: {
    backgroundColor: '#4A90D9',
  },
  locationBtnInner: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  locationIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#666',
    justifyContent: 'center',
    alignItems: 'center',
  },
  locationIconActive: {
    borderColor: 'white',
  },
  locationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#666',
  },
  locationDotActive: {
    backgroundColor: 'white',
  },
  compassArrow: {
    position: 'absolute',
    top: 6,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: 'white',
  },
});
