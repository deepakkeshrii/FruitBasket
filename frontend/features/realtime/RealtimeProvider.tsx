'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useToast } from '@/components/common/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { useCart } from '@/features/cart/CartProvider';
import { formatPrice, ORDER_STATUS_LABEL } from '@/lib/utils/format';
import type { OrderStatus } from '@/types';

/**
 * One Server-Sent Events connection per browser tab (GET /api/v1/events), opened while a user is logged in.
 * The browser reconnects by itself after a drop; on reconnect we emit "reconnected" so pages re-fetch
 * anything they may have missed. Events carry only small ids and labels: pages re-fetch through the normal API.
 */
export type RealtimeType =
  | 'order.created'
  | 'order.updated'
  | 'delivery.assigned'
  | 'return.requested'
  | 'stock.low'
  | 'review.created'
  | 'review.moderated'
  | 'wholesale.application'
  | 'wholesale.reviewed'
  | 'reconnected';

export interface RealtimeEvent {
  type: RealtimeType;
  data: Record<string, any>;
}

type Listener = (e: RealtimeEvent) => void;

interface RealtimeState {
  connected: boolean;
  subscribe: (types: RealtimeType[], fn: Listener) => () => void;
}

const RealtimeContext = createContext<RealtimeState>({ connected: false, subscribe: () => () => undefined });

const EVENT_TYPES: RealtimeType[] = [
  'order.created', 'order.updated', 'delivery.assigned', 'return.requested', 'stock.low',
  'review.created', 'review.moderated', 'wholesale.application', 'wholesale.reviewed',
];

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user, refresh: refreshUser } = useAuth();
  const { refresh: refreshCart } = useCart();
  const toast = useToast();
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Set<{ types: Set<RealtimeType>; fn: Listener }>());

  // Latest values for the long-lived EventSource handlers, without reconnecting when they change.
  const latest = useRef({ user, toast, refreshUser, refreshCart });
  latest.current = { user, toast, refreshUser, refreshCart };

  const dispatch = useCallback((e: RealtimeEvent) => {
    for (const l of [...listeners.current]) if (l.types.has(e.type)) l.fn(e);
  }, []);

  const announce = useCallback((e: RealtimeEvent) => {
    const { user, toast, refreshUser, refreshCart } = latest.current;
    if (!user) return;
    const can = (p: string) => user.permissions.includes(p);
    const d = e.data;
    switch (e.type) {
      case 'order.created':
        if (user.isStaff && can('orders.view')) {
          toast(`New order ${d.orderNumber} · ${formatPrice(d.total)}`, 'info');
        }
        break;
      case 'order.updated':
        // Customers hear about their own order; staff and riders just see their screens refresh.
        if (!user.isStaff) toast(`Your order ${d.orderNumber} is now: ${ORDER_STATUS_LABEL[d.status as OrderStatus] ?? d.status}`, 'info');
        break;
      case 'delivery.assigned':
        toast(`New delivery assigned: ${d.orderNumber}`, 'info');
        break;
      case 'return.requested':
        toast(`Return requested for ${d.orderNumber}`, 'info');
        break;
      case 'stock.low':
        toast(`Low stock: ${d.name} (${d.onHand} ${d.unit} left)`, 'danger');
        break;
      case 'review.created':
        if (d.pending) toast(`New review of ${d.productName} is waiting for approval`, 'info');
        break;
      case 'review.moderated':
        if (!can('reviews.manage')) {
          toast(d.status === 'approved' ? `Your review of ${d.productName} is now published.` : d.status === 'rejected' ? `Your review of ${d.productName} was not published.` : `We replied to your review of ${d.productName}.`, d.status === 'rejected' ? 'danger' : 'success');
        }
        break;
      case 'wholesale.application':
        toast(`New wholesale application: ${d.businessName}`, 'info');
        break;
      case 'wholesale.reviewed':
        if (!can('wholesale.manage')) {
          toast(d.status === 'approved' ? 'Your wholesale account is approved. Wholesale prices are now active.' : `Your wholesale application was ${d.status}.`, d.status === 'approved' ? 'success' : 'info');
          // The shopper's pricing channel changed: reload the profile and cart.
          void refreshUser().then(() => refreshCart());
        }
        break;
    }
  }, []);

  useEffect(() => {
    if (!user || typeof EventSource === 'undefined') {
      setConnected(false);
      return;
    }
    const source = new EventSource('/api/v1/events', { withCredentials: true });
    let hadError = false;
    source.onopen = () => {
      setConnected(true);
      if (hadError) {
        hadError = false;
        dispatch({ type: 'reconnected', data: {} });
      }
    };
    source.onerror = () => {
      hadError = true;
      setConnected(false);
    };
    for (const type of EVENT_TYPES) {
      source.addEventListener(type, (ev) => {
        let data: Record<string, any> = {};
        try {
          data = JSON.parse((ev as MessageEvent).data);
        } catch {
          return;
        }
        const event = { type, data } as RealtimeEvent;
        announce(event);
        dispatch(event);
      });
    }
    return () => {
      source.close();
      setConnected(false);
    };
  }, [user?.id, announce, dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

  const subscribe = useCallback((types: RealtimeType[], fn: Listener) => {
    const entry = { types: new Set(types), fn };
    listeners.current.add(entry);
    return () => {
      listeners.current.delete(entry);
    };
  }, []);

  const value = useMemo(() => ({ connected, subscribe }), [connected, subscribe]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export const useRealtimeStatus = () => useContext(RealtimeContext).connected;

/**
 * Run `handler` when any of `types` arrives (and after a reconnect). Bursts are merged into one call,
 * so five quick events cause one re-fetch.
 */
export function useRealtime(types: RealtimeType[], handler: (e: RealtimeEvent) => void, debounceMs = 400) {
  const { subscribe } = useContext(RealtimeContext);
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const key = types.join(',');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: RealtimeEvent | undefined;
    const off = subscribe([...types, 'reconnected'], (e) => {
      last = e;
      clearTimeout(timer);
      timer = setTimeout(() => last && handlerRef.current(last), debounceMs);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribe, key, debounceMs]);
}
