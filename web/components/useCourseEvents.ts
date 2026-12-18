"use client";

import { useEffect, useRef, useState } from "react";

export type CourseEvent =
  | { type: "course.liked"; courseId: string; likes: number }
  | { type: "enrollment.created" | "enrollment.deleted"; courseId: string; enrolled: number }
  | { type: "course.updated" | "course.deleted"; courseId: string };

export type LiveStatus = "off" | "connecting" | "online" | "reconnecting";

type Handlers = {
  onEvent: (event: CourseEvent) => void;
  /** after a dropped connection comes back: events may have been missed */
  onRecovered: () => void;
};

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "";
const MAX_DELAY_SECONDS = 30;
const PING_SECONDS = 25;

/**
 * RT-04: a live connection for one course page. It asks this site for a one-time
 * ticket, reconnects after 1, 2, 4 ... 30 seconds when the connection drops, and
 * closes when the page is left. Only for a signed-in user: a ticket needs a session.
 */
export function useCourseEvents(courseId: string, enabled: boolean, handlers: Handlers): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>(enabled ? "connecting" : "off");
  // the latest handlers without reconnecting when the component re-renders
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (!enabled || !WS_URL) return;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    let delay = 1;
    let dropped = false;
    let left = false;

    function scheduleReconnect() {
      if (left) return;
      setStatus("reconnecting");
      dropped = true;
      retryTimer = setTimeout(connect, delay * 1000);
      delay = Math.min(delay * 2, MAX_DELAY_SECONDS);
    }

    async function connect() {
      let ticket: string;
      try {
        const res = await fetch("/api/ws/ticket", { method: "POST" });
        if (res.status === 401) {
          // the session has ended: no live updates until the user signs in again
          setStatus("off");
          return;
        }
        if (!res.ok) throw new Error(`ticket: ${res.status}`);
        ticket = ((await res.json()) as { ticket: string }).ticket;
      } catch {
        scheduleReconnect();
        return;
      }
      if (left) return;

      socket = new WebSocket(`${WS_URL}?ticket=${encodeURIComponent(ticket)}`);
      socket.onopen = () => {
        setStatus("online");
        delay = 1;
        if (dropped) {
          dropped = false;
          handlersRef.current.onRecovered();
        }
        // a quiet connection can be cut by proxies; ping is the one allowed message
        pingTimer = setInterval(() => socket?.send('{"type":"ping"}'), PING_SECONDS * 1000);
      };
      socket.onmessage = (message) => {
        let event: CourseEvent;
        try {
          event = JSON.parse(String(message.data)) as CourseEvent;
        } catch {
          return;
        }
        if (event.courseId === courseId) handlersRef.current.onEvent(event);
      };
      socket.onclose = () => {
        clearInterval(pingTimer);
        socket = null;
        scheduleReconnect();
      };
    }

    void connect();
    return () => {
      left = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      socket?.close();
    };
  }, [courseId, enabled]);

  return enabled ? status : "off";
}
