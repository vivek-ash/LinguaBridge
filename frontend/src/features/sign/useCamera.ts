import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'live'
  | 'denied'
  | 'not-found'
  | 'insecure'
  | 'error';

export interface CameraDevice {
  deviceId: string;
  label: string;
}

export interface UseCameraReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  errorMessage: string | null;
  devices: CameraDevice[];
  selectedDeviceId: string;
  start: (deviceId?: string) => Promise<void>;
  stop: () => void;
  selectDevice: (deviceId: string) => Promise<void>;
}

const IDEAL_WIDTH = 1280;
const IDEAL_HEIGHT = 720;
const IDEAL_FPS = 30;

function stopMediaStream(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.onended = null;
    track.stop();
  }
}

async function listVideoDevices(): Promise<CameraDevice[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
      .filter((d) => d.kind === 'videoinput')
      .map((d, index) => ({
        deviceId: d.deviceId,
        label: d.label.trim() || `Camera ${index + 1}`,
      }));
  } catch {
    return [];
  }
}

export function useCamera(): UseCameraReturn {
  const { pathname } = useLocation();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  const [status, setStatus] = useState<CameraStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<CameraDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  const stopTracks = useCallback(() => {
    requestIdRef.current += 1;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mountedRef.current) {
      setStream(null);
    }
  }, []);

  const stop = useCallback(() => {
    stopTracks();
    if (mountedRef.current) {
      setErrorMessage(null);
      setStatus('idle');
    }
  }, [stopTracks]);

  const applyDevices = useCallback((cameras: CameraDevice[]) => {
    if (!mountedRef.current) return;
    setDevices(cameras);
    setSelectedDeviceId((prev) => {
      if (prev && cameras.some((c) => c.deviceId === prev)) return prev;
      return cameras[0]?.deviceId ?? '';
    });
  }, []);

  const requestStream = useCallback(
    async (targetDeviceId: string, allowFallback: boolean) => {
      const attemptStream = async (deviceId: string, canFallback: boolean): Promise<void> => {
        if (
          typeof window === 'undefined' ||
          !window.isSecureContext ||
          !navigator.mediaDevices?.getUserMedia
        ) {
          setStatus('insecure');
          setErrorMessage(
            'Camera access requires a secure context (localhost or HTTPS). Open LinguaBridge at http://localhost:5173 or over HTTPS and try again.'
          );
          return;
        }

        stopTracks();
        const reqId = ++requestIdRef.current;
        setStatus('requesting');
        setErrorMessage(null);

        try {
          const videoConstraints: MediaTrackConstraints = {
            width: { ideal: IDEAL_WIDTH },
            height: { ideal: IDEAL_HEIGHT },
            frameRate: { ideal: IDEAL_FPS },
            ...(deviceId
              ? { deviceId: { exact: deviceId } }
              : { facingMode: { ideal: 'user' } }),
          };

          const mediaStream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });

          // Cancel if unmounted, superseded by Stop/Start, or tab became hidden while waiting
          if (
            !mountedRef.current ||
            requestIdRef.current !== reqId ||
            document.visibilityState === 'hidden'
          ) {
            stopMediaStream(mediaStream);
            return;
          }

          const [videoTrack] = mediaStream.getVideoTracks();
          if (!videoTrack) {
            stopMediaStream(mediaStream);
            setStatus('not-found');
            setErrorMessage('No active video track returned by the camera.');
            return;
          }

          videoTrack.onended = () => {
            if (!mountedRef.current || streamRef.current !== mediaStream) return;
            stopMediaStream(mediaStream);
            streamRef.current = null;
            if (videoRef.current) {
              videoRef.current.srcObject = null;
            }
            setStream(null);
            setStatus('error');
            setErrorMessage(
              'Camera disconnected or closed by another app. Check your device and click Start camera to try again.'
            );
            void listVideoDevices().then(applyDevices);
          };

          const activeDeviceId = videoTrack.getSettings().deviceId;
          if (activeDeviceId) {
            setSelectedDeviceId(activeDeviceId);
          }

          streamRef.current = mediaStream;
          setStream(mediaStream);
          setStatus('live');
          void listVideoDevices().then(applyDevices);
        } catch (err) {
          if (!mountedRef.current || requestIdRef.current !== reqId) return;

          const name = err instanceof DOMException ? err.name : '';

          if (
            (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') &&
            deviceId &&
            canFallback
          ) {
            setSelectedDeviceId('');
            await attemptStream('', false);
            return;
          }

          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            setStatus('denied');
            setErrorMessage(
              'Camera permission was denied. Click the camera or lock icon in your browser address bar, set Camera to Allow, and try again.'
            );
            return;
          }

          if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
            setStatus('not-found');
            setErrorMessage('No camera was found on this device. Connect a webcam and try again.');
            void listVideoDevices().then(applyDevices);
            return;
          }

          if (name === 'SecurityError') {
            setStatus('insecure');
            setErrorMessage(
              'Camera access requires localhost or HTTPS. Open LinguaBridge on a secure origin and try again.'
            );
            return;
          }

          if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
            setStatus('error');
            setErrorMessage(
              'Camera is busy or unavailable. Close other apps using your camera (such as Zoom, Teams, or OBS) and try again.'
            );
            return;
          }

          setStatus('error');
          setErrorMessage(
            err instanceof Error && err.message
              ? err.message
              : 'Could not access the camera. Please check your device settings and try again.'
          );
        }
      };

      await attemptStream(targetDeviceId, allowFallback);
    },
    [applyDevices, stopTracks]
  );

  const start = useCallback(
    async (overrideDeviceId?: string) => {
      const targetId = overrideDeviceId ?? selectedDeviceId;
      await requestStream(targetId, true);
    },
    [requestStream, selectedDeviceId]
  );

  const selectDevice = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      if (status === 'live' || status === 'requesting') {
        await requestStream(deviceId, true);
      }
    },
    [requestStream, status]
  );

  // Sync MediaStream onto the <video> element once mounted
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (status === 'live' && stream) {
      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      void video.play().catch(() => {});
    } else if (video.srcObject) {
      video.srcObject = null;
    }
  }, [status, stream]);

  // Passive device list & hotplug detection
  useEffect(() => {
    let active = true;
    void listVideoDevices().then((cameras) => {
      if (active) applyDevices(cameras);
    });
    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!mediaDevices?.addEventListener) {
      return () => {
        active = false;
      };
    }
    const handleDeviceChange = () => {
      void listVideoDevices().then((cameras) => {
        if (active) applyDevices(cameras);
      });
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      active = false;
      mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [applyDevices]);

  // Stop every track when the tab becomes hidden or page hides
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopTracks();
        setErrorMessage(null);
        setStatus('idle');
      }
    };
    const handlePageHide = () => {
      stopTracks();
      setErrorMessage(null);
      setStatus('idle');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [stopTracks]);

  // Stop every track on route change
  useEffect(() => {
    return () => {
      stopTracks();
    };
  }, [pathname, stopTracks]);

  // Stop every track on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTracks();
    };
  }, [stopTracks]);

  return {
    videoRef,
    status,
    errorMessage,
    devices,
    selectedDeviceId,
    start,
    stop,
    selectDevice,
  };
}
