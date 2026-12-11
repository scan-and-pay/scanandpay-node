import type React from 'react';
import { LINK_PASS_LABEL } from '../constants';
import type { PaymentSession } from '../types';

export interface LinkPassProps {
  session: Pick<PaymentSession, 'payUrl'>;
  theme?: 'light' | 'dark';
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}

const PAY_URL = /^https:\/\/[A-Za-z0-9.-]+\/p\/SP_SESS_[A-Za-z0-9_-]{27}$/;

const linkCss = `
  [data-scanpay-link-pass-default]:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -4px;
  }
  @media (hover: none) and (pointer: coarse) {
    [data-scanpay-link-pass-default] {
      --scanpay-link-width: 100%;
      --scanpay-link-height: 48px;
      --scanpay-link-font-size: 17px;
      --scanpay-link-color: #ffffff;
      --scanpay-link-background: #008080;
    }
  }
`;

export const LinkPass: React.FC<LinkPassProps> = ({
  session,
  theme = 'light',
  label = LINK_PASS_LABEL,
  className,
  style,
}) => {
  if (typeof session.payUrl !== 'string' || !PAY_URL.test(session.payUrl)) return null;

  const customClass = className?.trim();
  const useDefaultLook = !customClass;
  const defaultStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    width: 'var(--scanpay-link-width, fit-content)',
    maxWidth: '100%',
    minHeight: 'var(--scanpay-link-height, 44px)',
    margin: '0 auto 20px',
    padding: '8px 16px',
    border: '1px solid #008080',
    borderRadius: '8px',
    color: `var(--scanpay-link-color, ${theme === 'dark' ? '#ffffff' : '#008080'})`,
    background: 'var(--scanpay-link-background, transparent)',
    fontFamily: 'Outfit, system-ui, -apple-system, sans-serif',
    fontSize: 'var(--scanpay-link-font-size, 16px)',
    fontWeight: 600,
    textAlign: 'center',
    textDecoration: 'none',
    overflowWrap: 'anywhere',
  };

  return (
    <>
      <a
        href={session.payUrl}
        className={customClass ? `scanpay-link-pass ${customClass}` : 'scanpay-link-pass'}
        data-scanpay-link-pass-default={useDefaultLook ? '' : undefined}
        style={useDefaultLook ? { ...defaultStyle, ...style } : style}
        target="_blank"
        rel="noopener noreferrer"
      >
        {label}
      </a>
      {useDefaultLook && <style>{linkCss}</style>}
    </>
  );
};
