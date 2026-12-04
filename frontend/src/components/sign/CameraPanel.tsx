import {
  Camera,
  VideoOff,
  Loader2,
  ShieldAlert,
  AlertTriangle,
  Lock,
  Square,
  Play,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Tip } from '@/components/common/Tip';
import { cn } from '@/lib/utils';
import type { UseCameraReturn } from '@/features/sign/useCamera';

interface CameraPanelProps {
  camera: UseCameraReturn;
}

export function CameraPanel({ camera }: CameraPanelProps) {
  const {
    videoRef,
    status,
    errorMessage,
    devices,
    selectedDeviceId,
    start,
    stop,
    selectDevice,
  } = camera;

  const isLive = status === 'live';
  const isRequesting = status === 'requesting';

  return (
    <div className="flex min-h-[340px] flex-col md:min-h-[clamp(360px,calc(100dvh-23rem),640px)]">
      {/* Header bar — matches Translator left pane */}
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-foreground">
            <span
              className={cn(
                'size-2 shrink-0 rounded-full',
                isLive
                  ? 'bg-mint'
                  : isRequesting
                  ? 'animate-pulse bg-sun'
                  : status === 'idle'
                  ? 'bg-muted-foreground'
                  : 'bg-destructive'
              )}
              aria-hidden
            />
            <span>
              {isLive
                ? 'Camera live'
                : isRequesting
                ? 'Starting camera'
                : status === 'idle'
                ? 'Camera ready'
                : 'Camera unavailable'}
            </span>
          </span>

          {devices.length > 1 && (
            <Tip label="Select camera">
              <select
                aria-label="Select camera"
                value={selectedDeviceId}
                disabled={isRequesting}
                onChange={(e) => void selectDevice(e.target.value)}
                className="max-w-[190px] cursor-pointer truncate rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground outline-none transition-colors focus:border-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                {devices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
            </Tip>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isLive ? (
            <button
              type="button"
              onClick={stop}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-rose-soft px-4 py-2 text-sm font-semibold text-rose transition-colors hover:bg-rose/15 active:scale-[0.98]"
            >
              <Square className="size-3.5 fill-current" />
              Stop camera
            </button>
          ) : (
            <button
              type="button"
              disabled={isRequesting}
              onClick={() => void start()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-[filter,transform] hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRequesting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Requesting
                </>
              ) : (
                <>
                  <Play className="size-3.5 fill-current" />
                  Start camera
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Camera stage */}
      <div className="flex flex-1 flex-col px-4 pb-4 sm:px-5 sm:pb-5">
        <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-2xl bg-muted/50">
          {/* Underlying video data stays unmirrored; CSS scaleX(-1) mirrors preview visually only */}
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            aria-label="Live camera preview"
            className={cn(
              'h-full w-full -scale-x-100 object-cover',
              !isLive && 'hidden'
            )}
          />

          {status === 'idle' && (
            <div className="w-full p-4">
              <EmptyState
                icon={Camera}
                title="Camera is off"
                description="Start your camera to sign in front of the lens. Video stays in your browser and is never uploaded."
                action={{ label: 'Start camera', onClick: () => void start() }}
              />
            </div>
          )}

          {status === 'requesting' && (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center justify-center px-6 py-12 text-center"
            >
              <Loader2 className="mb-3 size-8 animate-spin text-primary" />
              <p className="text-base font-bold text-foreground">Waiting for camera permission</p>
              <p className="mt-1 max-w-[40ch] text-sm text-muted-foreground">
                Allow camera access in your browser prompt to begin.
              </p>
            </div>
          )}

          {status === 'denied' && (
            <div className="w-full p-4">
              <EmptyState
                icon={ShieldAlert}
                title="Camera permission blocked"
                description={
                  errorMessage ??
                  'Click the camera or lock icon in your browser address bar, allow camera access for this site, and try again.'
                }
                action={{ label: 'Try again', onClick: () => void start() }}
              />
            </div>
          )}

          {status === 'not-found' && (
            <div className="w-full p-4">
              <EmptyState
                icon={VideoOff}
                title="No camera found"
                description={
                  errorMessage ??
                  'No camera device was detected. Connect a webcam and try again.'
                }
                action={{ label: 'Check again', onClick: () => void start() }}
              />
            </div>
          )}

          {status === 'insecure' && (
            <div className="w-full p-4">
              <EmptyState
                icon={Lock}
                title="Secure context required"
                description={
                  errorMessage ??
                  'Camera access requires localhost or HTTPS. Open LinguaBridge on http://localhost:5173 or HTTPS and try again.'
                }
                action={{ label: 'Retry', onClick: () => void start() }}
              />
            </div>
          )}

          {status === 'error' && (
            <div className="w-full p-4">
              <EmptyState
                icon={AlertTriangle}
                title="Camera unavailable"
                description={
                  errorMessage ??
                  'The camera is busy in another app or encountered a hardware error.'
                }
                action={{ label: 'Try again', onClick: () => void start() }}
              />
            </div>
          )}
        </div>

        {/* Footer note matching Translator left-pane status height */}
        <div className="flex min-h-10 items-center justify-between pt-2 text-xs text-muted-foreground">
          <span>
            {isLive
              ? 'Preview mirrored for comfort • Processed locally in browser'
              : 'Local processing only • Camera stops automatically if you leave'}
          </span>
          {devices.length > 0 && (
            <span className="tabular-nums">
              {devices.length} {devices.length === 1 ? 'camera' : 'cameras'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
