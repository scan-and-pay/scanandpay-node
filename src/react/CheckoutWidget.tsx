import React, { useEffect, useState } from 'react';
import { PaymentSession } from '../types';
import { usePaymentStatus } from './index';
import { LinkPass } from './LinkPass';
import { formatTimeLeft, shouldShowLinkPass } from './checkout-status';

export interface CheckoutWidgetProps {
  session: PaymentSession;
  pollUrl: string;
  onSuccess?: (sessionId: string) => void;
  onExpired?: () => void;
  theme?: 'light' | 'dark';
  /** Override wordmark URLs (e.g. self-hosted under strict CSP). Defaults
   *  to Scan & Pay-hosted assets — see docs/design/qr-card-spec.md. */
  paytoWordmarkUrl?: string;
  payidWordmarkUrl?: string;
  showLinkPass?: boolean;
}

const DEFAULT_PAYTO_WORDMARK = 'https://shop.scanandpay.com.au/PayTo_wordmark-Black-WEB.png';
const DEFAULT_PAYID_WORDMARK = 'https://shop.scanandpay.com.au/PayID_wordmark-Black.png';
const PAYMENT_FAILED_COLOR = '#ff4d4d';

function WaitingRow({ expiresAt, theme, accentColor }: {
  expiresAt: PaymentSession['expiresAt'];
  theme: 'light' | 'dark';
  accentColor: string;
}) {
  const [now, setNow] = useState(Date.now);
  const timeLeft = formatTimeLeft(expiresAt, now);
  const isCountingDown = timeLeft !== null;
  const isExpiring = timeLeft === '1:00' || timeLeft?.startsWith('0:');

  useEffect(() => {
    if (!isCountingDown) return;

    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isCountingDown]);

  return (
    <>
      <div className="scanpay-spinner" style={{
        width: '18px',
        height: '18px',
        border: `2px solid ${accentColor}`,
        borderTopColor: 'transparent',
        borderRadius: '50%',
        animation: 'scanpay-spin 0.8s linear infinite',
      }} />
      <span role="timer" suppressHydrationWarning style={{
        fontVariantNumeric: 'tabular-nums',
        fontWeight: isCountingDown ? 700 : 500,
        opacity: isCountingDown && !isExpiring ? 0.75 : 1,
        color: isExpiring ? (theme === 'dark' ? PAYMENT_FAILED_COLOR : '#C62828') : undefined,
      }}>
        {isCountingDown ? `Waiting for payment · Expires in ${timeLeft}` : 'Waiting for payment...'}
      </span>
    </>
  );
}

export const CheckoutWidget: React.FC<CheckoutWidgetProps> = ({
  session,
  pollUrl,
  onSuccess,
  onExpired,
  theme = 'light',
  paytoWordmarkUrl = DEFAULT_PAYTO_WORDMARK,
  payidWordmarkUrl = DEFAULT_PAYID_WORDMARK,
  showLinkPass = true,
}) => {
  const { status, isPaid, isTerminal } = usePaymentStatus(session.sessionId, pollUrl, session.status);
  
  const textColor = theme === 'dark' ? '#ffffff' : '#0A0118';
  const dangerColor = theme === 'dark' ? PAYMENT_FAILED_COLOR : '#C62828';
  const successColor = theme === 'dark' ? '#2bc48a' : '#1E8E5A';
  const accentColor = '#008080'; // Scan & Pay Teal

  useEffect(() => {
    if (isPaid) {
      onSuccess?.(session.sessionId);
    } else if (isTerminal && status !== 'PAID') {
      onExpired?.();
    }
  }, [isPaid, isTerminal, status, session.sessionId, onSuccess, onExpired]);

  return (
    <div
      className="scanpay-checkout"
      style={{
        fontFamily: 'Outfit, system-ui, -apple-system, sans-serif',
        maxWidth: '400px',
        margin: '20px auto',
        color: textColor,
        textAlign: 'center',
      }}
    >
      <div style={{ marginBottom: '20px' }}>
        <div style={{ fontSize: '36px', fontWeight: 800 }}>
          {new Intl.NumberFormat('en-AU', { style: 'currency', currency: session.currency || 'AUD' }).format(session.amountCents / 100)}
        </div>
        <div style={{ fontSize: '14px', fontWeight: 600, opacity: 0.75 }}>{session.currency}</div>
      </div>

      {!isTerminal && (
        <>
          <div style={{ background: '#ffffff', padding: '20px', borderRadius: '16px', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '16px', marginBottom: '20px', border: '1px solid #eeeeee', boxShadow: '0 12px 24px rgba(0,0,0,0.10)', boxSizing: 'border-box', maxWidth: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '14px' }}>
              <img src={paytoWordmarkUrl} alt="PayTo" style={{ height: '22px', width: 'auto', display: 'block' }} loading="eager" decoding="sync" />
              <span aria-hidden="true" style={{ height: '20px', width: '1px', background: '#d1d5db' }} />
              <img src={payidWordmarkUrl} alt="PayID" style={{ height: '22px', width: 'auto', display: 'block' }} loading="eager" decoding="sync" />
            </div>
            <img className="scanpay-qr-image" src={session.qrUrl} alt="QR Pass — scan, then confirm with your passkey to pay with PayTo PayID" style={{ display: 'block', width: 'var(--scanpay-qr-size, 234px)', maxWidth: '100%', height: 'auto', aspectRatio: '1 / 1', imageRendering: 'pixelated' }} />
          </div>

          {showLinkPass && shouldShowLinkPass(session.status) && <LinkPass session={session} theme={theme} />}

          <div style={{ fontSize: '14px', fontWeight: 700, letterSpacing: '0.5px', opacity: 0.75, textAlign: 'center', marginBottom: '20px' }}>
            Scan → Passkey → Paid
          </div>
        </>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', fontSize: '14px', fontWeight: 500 }}>
        {!isTerminal ? (
          <WaitingRow key={session.expiresAt} expiresAt={session.expiresAt} theme={theme} accentColor={accentColor} />
        ) : status === 'PAID' ? (
          <span style={{ fontWeight: 700 }}>
            <span style={{ color: successColor }}>✓</span> Payment Successful
          </span>
        ) : status === 'EXPIRED' ? (
          <span style={{ color: dangerColor }}>✕ Payment expired. Please try again.</span>
        ) : (
          <span style={{ color: dangerColor }}>✕ Payment failed. Please try again.</span>
        )}
      </div>

      <style>
        {`
          @keyframes scanpay-spin { to { transform: rotate(360deg); } }
          @media (hover: none) and (pointer: coarse) and (max-width: 599px), (hover: none) and (pointer: coarse) and (max-height: 599px) {
            .scanpay-checkout .scanpay-qr-image { --scanpay-qr-size: 176px; }
          }
        `}
      </style>
    </div>
  );
};
