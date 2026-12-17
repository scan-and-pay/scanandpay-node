import { useState, useEffect } from 'react';
import { shouldCheckOnPageShow, shouldCheckOnVisible, shouldShowLinkPass, statusUrl } from './checkout-status';

export * from './CheckoutWidget';
export { LinkPass, type LinkPassProps } from './LinkPass';
export { LINK_PASS_LABEL } from '../constants';

export function usePaymentStatus(sessionId: string | null, pollUrl: string, initialStatus = 'WAITING') {
  const [payment, setPayment] = useState<{ sessionId: string; status: string } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const status = payment?.sessionId === sessionId && shouldShowLinkPass(initialStatus)
    ? payment.status
    : initialStatus;
  const isPaid = status === 'PAID';
  const isTerminal = !shouldShowLinkPass(status);

  useEffect(() => {
    if (!sessionId || isTerminal) return;

    let stopped = false;
    let inFlight = false;

    const poll = async () => {
      if (stopped || inFlight) return;
      inFlight = true;

      try {
        const res = await fetch(statusUrl(pollUrl, sessionId, document.baseURI));
        const data = await res.json();
        if (stopped) return;

        const nextStatus = data.status;
        setPayment((previous) => {
          const previousStatus = previous?.sessionId === sessionId ? previous.status : initialStatus;
          return previousStatus === nextStatus ? previous : { sessionId, status: nextStatus };
        });

        if (!shouldShowLinkPass(nextStatus)) {
          stopped = true;
          clearInterval(interval);
        }
      } catch (err) {
        if (!stopped) setError(err instanceof Error ? err : new Error('Polling failed'));
      } finally {
        inFlight = false;
      }
    };

    const interval = setInterval(poll, 3000);
    const onVisibilityChange = () => {
      if (shouldCheckOnVisible({ visible: document.visibilityState === 'visible', terminal: stopped })) void poll();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (shouldCheckOnPageShow({ persisted: event.persisted, terminal: stopped })) void poll();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      stopped = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [sessionId, isTerminal, initialStatus, pollUrl]);

  return { status, isPaid, isTerminal, error };
}
