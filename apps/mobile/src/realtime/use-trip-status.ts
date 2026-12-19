import { useEffect, useRef } from 'react';
import { MqttTopics, type RoundStatusMessage } from '@tour/shared';
import { realtime } from './mqtt-client';

/**
 * Nghe mở / đóng Round của các Trip (topic `tour/{tripId}/round/+/status`, retained).
 * Gom các tin đến gần nhau (retained của nhiều Round tới cùng lúc khi vừa subscribe) thành 1 lần gọi.
 */
export function useTripRoundStatus(
  tripIds: string[],
  onChange: (messages: RoundStatusMessage[]) => void,
): void {
  const handler = useRef(onChange);
  useEffect(() => {
    handler.current = onChange;
  });
  const key = [...new Set(tripIds)].sort().join('|');

  useEffect(() => {
    if (!key) return undefined;
    let pending: RoundStatusMessage[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const offs = key.split('|').map(tripId =>
      realtime.subscribe(MqttTopics.status(tripId, '+'), (_t, body) => {
        pending.push(body as RoundStatusMessage);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          const batch = pending;
          pending = [];
          timer = null;
          handler.current(batch);
        }, 300);
      }),
    );
    return () => {
      if (timer) clearTimeout(timer);
      offs.forEach(off => off());
    };
  }, [key]);
}
