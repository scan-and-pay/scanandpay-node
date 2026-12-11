export function shouldShowLinkPass(status: string): boolean {
  return status !== 'PAID' && status !== 'FAILED' && status !== 'EXPIRED';
}

export function shouldCheckOnPageShow({ persisted, terminal }: {
  persisted: boolean;
  terminal: boolean;
}): boolean {
  return persisted && !terminal;
}

export function shouldCheckOnVisible({ visible, terminal }: {
  visible: boolean;
  terminal: boolean;
}): boolean {
  return visible && !terminal;
}
