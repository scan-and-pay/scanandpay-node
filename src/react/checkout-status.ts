export function formatTimeLeft(expiresAt: string | null | undefined, now: number): string | null {
  const seconds = Math.ceil((Date.parse(expiresAt ?? '') - now) / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;

  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function shouldShowLinkPass(status?: string | null): boolean {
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

export function statusUrl(pollUrl: string, sessionId: string, baseUrl: string): string {
  const url = new URL(pollUrl, baseUrl);
  // Read the merchant query verbatim and encode only a new session value.
  const queryPattern = /^[^?#]*\?([^#]*)/;
  const merchantQuery = queryPattern.exec(pollUrl)?.[1];
  const query = merchantQuery
    ?? (url.search ? queryPattern.exec(baseUrl)?.[1] : undefined)
    ?? '';
  const encodedValue = new URLSearchParams({ sessionId }).toString().slice('sessionId='.length);
  let found = false;
  const pairs = (query ? query.split('&') : []).flatMap(pair => {
    const value = new URLSearchParams('&' + pair).get('sessionId');
    if (value === null) return [pair];
    if (found) return [];
    found = true;
    if (value === sessionId) return [pair];
    const name = pair.split('=', 1)[0];
    return [name + '=' + encodedValue];
  });
  if (!found) pairs.push('sessionId=' + encodedValue);
  const updatedQuery = pairs.join('&');
  if (updatedQuery === merchantQuery) return pollUrl;

  const absoluteUrl = /^[a-z][a-z\d+.-]*:\/\//i.test(pollUrl) ? pollUrl : url.href;
  const address = absoluteUrl.split(/[?#]/, 1)[0];
  const fragment = pollUrl.match(/#[\s\S]*$/)?.[0] ?? '';
  return address + '?' + updatedQuery + fragment;
}
