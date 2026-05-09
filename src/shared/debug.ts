const PREFIX = '[Cerberus Debug]';

export function debugLog(message: string, details?: unknown): void {
  if (typeof details === 'undefined') {
    console.info(PREFIX, message);
    return;
  }

  console.info(PREFIX, message, details);
}

export function debugWarn(message: string, details?: unknown): void {
  if (typeof details === 'undefined') {
    console.warn(PREFIX, message);
    return;
  }

  console.warn(PREFIX, message, details);
}

export function debugError(message: string, details?: unknown): void {
  if (typeof details === 'undefined') {
    console.error(PREFIX, message);
    return;
  }

  console.error(PREFIX, message, details);
}
